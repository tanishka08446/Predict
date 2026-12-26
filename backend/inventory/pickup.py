"""Customer pickup reservations. Stock is released lazily on the next store request."""
import re
import secrets
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from .models import Batch, PickupOrder, Product, SalesLog
from .permissions import HasAccount, HasStoreSession


def pharmacy(product):
    return bool(re.search(r"^(MED|PHR)-|\b(rx|otc|prescription)\b|pharma|medicine|medical|health|drug|tablet|caplet|capsule|insulin|antibiotic|pain relief|vitamin|supplement|diabetes|first aid|injectable|bandage|eye care|ear care|skin care|fever|cough|allergy|chronic care|digestive|gut health|heart|cold", f"{product.sku} {product.category} {product.name}", re.I))


def dispensing_class(product):
    if product.dispensing_class: return product.dispensing_class
    if re.search(r"\bOTC\b", product.category, re.I): return "OTC"
    if re.search(r"\bRx\b|prescription", product.category, re.I): return "Rx"
    return "Review"


def money(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def serialize(order):
    return {"code": order.code, "status": order.status, "created_at": order.created_at,
            "expires_at": order.expires_at, "items": [
                {k: v for k, v in item.items() if k != "allocations"} for item in order.items
            ], "total": order.total, "savings": order.savings}


def expire_holds(store):
    from .views import _log
    with transaction.atomic():
        expired = list(PickupOrder.objects.select_for_update().filter(
            store=store, status__in=("HELD", "RECEIVED", "PREPARING", "READY"), expires_at__lte=timezone.now()))
        for order in expired:
            for item in order.items:
                for allocation in item["allocations"]:
                    batch = Batch.objects.select_for_update().filter(
                        pk=allocation["batch_id"], product_id=item["product_id"], product__store=store,
                        disposed=False).select_related("product").first()
                    if batch:
                        batch.quantity += allocation["quantity"]
                        batch.save(update_fields=["quantity"])
                        _log("PICKUP_RELEASED", batch.product, batch, delta=allocation["quantity"],
                             units=allocation["quantity"], details=f"Hold {order.code} expired; stock released.")
            order.status = "EXPIRED"
            order.save(update_fields=["status"])


@api_view(["GET", "POST"])
@permission_classes([HasAccount])
def pickup_orders(request):
    expire_holds(request.user.store)
    if request.method == "GET":
        orders = PickupOrder.objects.filter(store=request.user.store).select_related("customer").order_by("-created_at")
        if request.user.role == "customer": orders = orders.filter(customer=request.user)
        elif request.user.role != "staff": return Response({"detail": "Account access required."}, status=403)
        orders = orders[:100]
        data = [serialize(order) for order in orders]
        if request.user.role == "staff":
            for order, row in zip(orders, data): row.update({"customer_name": order.customer.full_name, "customer_email": order.customer.email})
        return Response({"orders": data})
    if request.user.role != "customer":
        return Response({"detail": "Customer access required."}, status=403)
    try:
        key = UUID(str(request.data.get("request_key", "")))
        raw = request.data.get("items")
        if not isinstance(raw, list) or not raw or len(raw) > 100:
            raise ValueError("Choose between 1 and 100 products.")
        quantities = {}
        for row in raw:
            product_id, qty = int(row["product_id"]), int(row["quantity"])
            if qty < 1 or qty > 10000 or product_id in quantities:
                raise ValueError("Invalid or duplicate product quantity.")
            quantities[product_id] = qty
    except (ValueError, TypeError, KeyError):
        return Response({"detail": "Provide a valid request key and product quantities."}, status=422)
    from .views import _log
    with transaction.atomic():
        existing = PickupOrder.objects.filter(request_key=key).first()
        if existing:
            if existing.customer_id != request.user.id or existing.store_id != request.user.store_id:
                return Response({"detail": "Invalid request key."}, status=409)
            return Response({**serialize(existing), "email_delivery": {"sent": False, "reason": "already_reserved"}})
        products = list(Product.objects.select_for_update().filter(store=request.user.store, id__in=quantities).order_by("id"))
        if len(products) != len(quantities):
            return Response({"detail": "A product is unavailable in this store."}, status=409)
        if any(pharmacy(p) and dispensing_class(p) != "OTC" for p in products) and request.data.get("pharmacy_ack") is not True:
            return Response({"detail": "Confirm pharmacist review for prescription or unclassified medicines."}, status=422)
        plans = []
        for product in products:
            batches = list(Batch.objects.select_for_update().filter(product=product, disposed=False, quantity__gt=0,
                printed_expiry__gte=timezone.localdate(), predicted_expiry__gte=timezone.localdate())
                .order_by("predicted_expiry", "printed_expiry", "id"))
            if sum(b.quantity for b in batches) < quantities[product.id]:
                return Response({"detail": f"Not enough fresh stock for {product.name}. Refresh your cart."}, status=409)
            plans.append((product, batches))
        items, total, savings = [], 0, 0
        for product, batches in plans:
            left, allocations, line_total = quantities[product.id], [], 0
            for batch in batches:
                take = min(left, batch.quantity)
                discount = 0 if pharmacy(product) else (batch.markdown_percent or 0)
                line_total += take * product.base_price * (1 - discount / 100)
                allocations.append({"batch_id": batch.id, "quantity": take})
                batch.quantity -= take
                batch.save(update_fields=["quantity"])
                left -= take
                if not left: break
            original = quantities[product.id] * product.base_price
            total += line_total
            savings += original - line_total
            items.append({"product_id": product.id, "name": product.name, "quantity": quantities[product.id],
                          "total": money(line_total), "savings": money(original-line_total), "allocations": allocations})
            _log("PICKUP_HELD", product, delta=-quantities[product.id], units=quantities[product.id],
                 details="Stock reserved for pickup.", request=request)
        code = secrets.token_hex(5).upper()
        order = PickupOrder.objects.create(store=request.user.store, customer=request.user, code=code, request_key=key,
            expires_at=timezone.now()+timedelta(hours=2), items=items, total=money(total), savings=money(savings))
    from .email_notifications import send_pickup_confirmation
    email_delivery = send_pickup_confirmation(order)
    return Response({**serialize(order), "email_delivery": email_delivery}, status=201)


@api_view(["PATCH"])
@permission_classes([HasAccount])
def update_pickup_order(request, code):
    from .views import _log
    expire_holds(request.user.store)
    with transaction.atomic():
        order = PickupOrder.objects.select_for_update().filter(store=request.user.store, code=code.upper()).first()
        if not order: return Response({"detail": "Pickup order not found."}, status=404)
        next_status = str(request.data.get("status", "")).upper()
        if request.user.role == "customer":
            if order.customer_id != request.user.id: return Response({"detail": "Pickup order not found."}, status=404)
            if next_status != "CANCELLED" or order.status not in ("RECEIVED", "PREPARING"):
                return Response({"detail": "This order can no longer be cancelled. Contact the store if you need help."}, status=409)
            for item in order.items:
                for allocation in item.get("allocations", []):
                    batch = Batch.objects.select_for_update().filter(pk=allocation["batch_id"], product_id=item["product_id"], product__store=order.store, disposed=False).first()
                    if batch:
                        batch.quantity += allocation["quantity"]
                        batch.save(update_fields=["quantity"])
                product = Product.objects.filter(pk=item["product_id"], store=order.store).first()
                if product: _log("PICKUP_CANCELLED", product, delta=item["quantity"], units=item["quantity"], details=f"Pickup {order.code} cancelled; stock released.", request=request)
        elif request.user.role == "staff":
            transitions = {"RECEIVED": "PREPARING", "PREPARING": "READY"}
            if transitions.get(order.status) != next_status:
                return Response({"detail": "Orders move from Received to Preparing to Ready for pickup. Use Mark collected at pickup."}, status=409)
        else:
            return Response({"detail": "Account access required."}, status=403)
        order.status = next_status
        order.save(update_fields=["status"])
    return Response(serialize(order))


@api_view(["POST"])
@permission_classes([HasStoreSession])
def collect_pickup(request, code):
    from .views import _log
    expire_holds(request.user.store)
    with transaction.atomic():
        order = PickupOrder.objects.select_for_update().filter(store=request.user.store, code=code.upper()).first()
        if not order: return Response({"detail": "Pickup code not found."}, status=404)
        if order.status != "READY": return Response({"detail": "Move the order to Ready for pickup before marking it collected."}, status=409)
        for item in order.items:
            product = Product.objects.filter(store=request.user.store, pk=item["product_id"]).first()
            if not product: return Response({"detail": "A reserved product was removed. Review the order."}, status=409)
        for item in order.items:
            product = Product.objects.get(store=request.user.store, pk=item["product_id"])
            SalesLog.objects.create(product=product, units_sold=item["quantity"], date=timezone.localdate())
            _log("SALE_RECORDED", product, delta=-item["quantity"], units=item["quantity"],
                 impact=item["total"], details=f"Pickup {order.code} collected.", request=request)
        order.status = "COLLECTED"
        order.save(update_fields=["status"])
    return Response(serialize(order))
