import csv, json, os, re, base64, secrets
from datetime import date, datetime, timedelta
from io import BytesIO, StringIO

from django.db import transaction
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from django.core.management import call_command
from django.contrib.auth.hashers import make_password, check_password
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.parsers import FormParser, MultiPartParser, JSONParser
from rest_framework.response import Response

from .models import ActivityLog, Batch, Product, SalesLog, StaffUser, Store
from .serializers import BatchSerializer, ProductSerializer, SalesLogSerializer, StoreSerializer
from .ai_engine import MODEL_NAMES, calculate_waste_risk, predict_effective_expiry
from .image_catalog import resolve_image
from .authentication import issue_access_token
from .permissions import HasAccount
from .email_notifications import send_staff_inventory_alert, send_expiry_due_alerts

def _sales(product_id):
    return list(SalesLog.objects.filter(product_id=product_id).order_by("date"))

def _prior_stock(batch):
    if batch.predicted_expiry < date.today() or batch.printed_expiry < date.today(): return 0
    earlier=Q(predicted_expiry__lt=batch.predicted_expiry) | Q(predicted_expiry=batch.predicted_expiry, printed_expiry__lt=batch.printed_expiry)
    same=Q(predicted_expiry=batch.predicted_expiry, printed_expiry=batch.printed_expiry)
    earlier |= same & (Q(pk__lt=batch.pk) if batch.pk else Q())
    return sum(Batch.objects.filter(product_id=batch.product_id, disposed=False, quantity__gt=0,
        predicted_expiry__gte=date.today(), printed_expiry__gte=date.today()).filter(earlier)
        .exclude(pk=batch.pk).values_list("quantity", flat=True))

def _risk(batch, history=None, prior_stock=None):
    return calculate_waste_risk(batch.product_id, batch.quantity, batch.predicted_expiry,
        history if history is not None else _sales(batch.product_id), optimal_temp=batch.product.optimal_temp,
        current_temp=batch.current_temp, printed_expiry=batch.printed_expiry, markdown_percent=batch.markdown_percent or 0,
        baseline_daily_demand=batch.product.baseline_daily_demand,
        prior_stock=_prior_stock(batch) if prior_stock is None else prior_stock)

def _recalc(batch, product, history=None):
    batch.predicted_expiry = predict_effective_expiry(batch.printed_expiry, batch.received_date, product.optimal_temp, batch.current_temp)
    risk = _risk(batch, history)
    batch.status = risk["status"].lower()
    return risk

def _dashboard(store):
    from .pickup import expire_holds
    expire_holds(store)
    products = list(Product.objects.filter(store=store).order_by("name"))
    batches = list(Batch.objects.filter(product__store=store, disposed=False).select_related("product").order_by("predicted_expiry", "printed_expiry", "id"))
    # One query for the store's sales history avoids an N+1 query on large
    # inventories (the import endpoint returns this dashboard after upload).
    product_ids = [p.id for p in products]
    sales = {pid: [] for pid in product_ids}
    for sale in SalesLog.objects.filter(product_id__in=product_ids).order_by("date").iterator():
        sales.setdefault(sale.product_id, []).append(sale)
    rows, inventory_value, risk_value, savings, waste_units = [], 0, 0, 0, 0
    ahead={}
    for b in batches:
        p = b.product
        risk = _risk(b, sales[p.id], ahead.get(p.id, 0)); value = b.quantity * p.base_price
        if b.predicted_expiry >= date.today() and b.printed_expiry >= date.today():
            ahead[p.id]=ahead.get(p.id,0)+max(0,b.quantity)
        inventory_value += value
        at_risk = risk["status"] in ("AT_RISK", "CRITICAL")
        units = int(risk["estimated_waste_units"]); discount = int(risk["recommended_discount_percent"])
        waste_units += units
        if at_risk:
            risk_value += value
            savings += units * p.base_price * (1 - discount / 100)
        rows.append({"id": b.id, "product_id": p.id, "sku": p.sku, "product_name": p.name, "category": p.category, "image_url": p.photo_data or p.image_url or resolve_image(p.name, p.category),
            "base_price": float(p.base_price), "optimal_temp": p.optimal_temp, "quantity": b.quantity,
            "received_date": b.received_date.isoformat(), "printed_expiry": b.printed_expiry.isoformat(),
            "predicted_expiry": b.predicted_expiry.isoformat(), "current_temp": b.current_temp,
            "markdown_percent": b.markdown_percent, "disposed": b.disposed, "status": risk["status"],
            "waste_risk": {"is_at_risk": at_risk, "predicted_sales": risk["predicted_sales"],
                "estimated_waste_units": units, "recommended_discount_percent": discount,
                "days_remaining": risk["days_remaining"], "daily_forecast": risk["daily_forecast"],
                "spoilage_probability": risk["spoilage_probability"], "model_confidence": risk["model_confidence"],
                "has_demand_data": risk["has_demand_data"],
                "explanation": risk["explanation"]}})
    rows.sort(key=lambda r: (r["predicted_expiry"], r["printed_expiry"], r["id"]))
    return {"kpis": {"total_inventory_value": round(inventory_value, 2), "at_risk_stock_value": round(risk_value, 2),
        "predicted_waste_reduction_savings": round(savings, 2), "estimated_waste_units": waste_units,
        "product_count": len(products), "batch_count": len(rows)}, "batches": rows,
        "products": ProductSerializer(products, many=True).data,
        "ai_telemetry": {"status":"online", "models":MODEL_NAMES,
            "forecast_model":"GradientBoostingRegressor with moving-average fallback",
            "thermal_model":"Arrhenius-inspired Q10 degradation",
            "vision_model":("Gemini multimodal with OCR fallback" if os.getenv("AI_API_KEY") and os.getenv("AI_PROVIDER","openai").lower()=="gemini"
                else "OpenAI multimodal with OCR fallback" if os.getenv("AI_API_KEY") or os.getenv("OPENAI_API_KEY")
                else "Tesseract OCR and heuristic parser (configure AI_API_KEY for multimodal vision)")}}

def _log(action, product, batch=None, delta=0, units=0, impact=0, details="", request=None):
    user = request.user if request and isinstance(request.user, StaffUser) else (StaffUser.objects.filter(pk=request.session.get("staff_id")).first() if request else None)
    ActivityLog.objects.create(store_id=product.store_id, user_id=user.id if user else None, staff_name=user.full_name if user else "Store staff", action_type=action, product_id=product.id,
        product_name=product.name, sku=product.sku, batch_id=batch.id if batch else None,
        quantity_delta=delta, units_affected=units, financial_impact=round(impact, 2), details=details)

@api_view(["GET"])
@permission_classes([AllowAny])
def health(request): return Response({"status": "ok"})

def _public_user(user):
    stores = user.stores.all() if user.role == "staff" else Store.objects.all()
    return {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role,
            "store": StoreSerializer(user.store).data, "stores": StoreSerializer(stores, many=True).data}

@api_view(["POST"])
@permission_classes([AllowAny])
def auth_register(request):
    name=str(request.data.get("full_name", "")).strip(); email=str(request.data.get("email", "")).strip().lower(); password=str(request.data.get("password", ""))
    if not name or not email or len(password)<10: return Response({"detail":"Name, email, and a password of at least 10 characters are required."},status=422)
    role = request.data.get("role", "customer")
    if role not in ("staff", "customer"): return Response({"detail":"Invalid account role."},status=400)
    if StaffUser.objects.filter(email=email, role=role).exists(): return Response({"detail":"An account with this email already exists in this portal. Choose Sign in."},status=409)
    slug=str(request.data.get("store_slug") or "").strip()
    if role == "staff" and slug:
        store=Store.objects.filter(slug=slug).first()
        if not store or not store.invite_hash or not check_password(str(request.data.get("invite_code") or ""), store.invite_hash):
            return Response({"detail":"A valid invitation from this store is required."},status=403)
    elif role == "staff":
        details={"name":request.data.get("store_name"), "store_type":request.data.get("store_type","general"),
                 "currency":request.data.get("currency","INR"), "logo_url":request.data.get("logo_url","")}
        serializer=StoreSerializer(data=details)
        if not serializer.is_valid(): return Response(serializer.errors,status=400)
        from django.utils.text import slugify
        with transaction.atomic():
            store=serializer.save(slug=(slugify(details["name"])[:120] or "store")+"-"+secrets.token_hex(4))
            user=StaffUser.objects.create(store=store,email=email,full_name=name,password_hash=make_password(password),role=role)
            user.stores.add(store)
        return Response({"user":_public_user(user), "access_token":issue_access_token(user)},status=201)
    else:
        store=Store.objects.filter(slug=slug or "default").first()
        if not store: return Response({"detail":"Store not found."},status=404)
    user=StaffUser.objects.create(store=store,email=email,full_name=name,password_hash=make_password(password),role=role)
    if role == "staff": user.stores.add(store)
    return Response({"user":_public_user(user), "access_token":issue_access_token(user)},status=201)

@api_view(["POST"])
@permission_classes([AllowAny])
def auth_login(request):
    role=request.data.get("role")
    if role and role not in ("staff", "customer"): return Response({"detail":"Invalid account role."},status=400)
    users=StaffUser.objects.filter(email=str(request.data.get("email", "")).strip().lower(),is_active=True)
    if role: users=users.filter(role=role)
    elif users.count() > 1: return Response({"detail":"Choose the staff or customer portal to sign in."},status=400)
    user=users.first()
    password=str(request.data.get("password", ""))
    if not user or not check_password(password,user.password_hash):
        if role:
            other=StaffUser.objects.filter(email=str(request.data.get("email", "")).strip().lower(),is_active=True).exclude(role=role).first()
            if other and check_password(password, other.password_hash):
                return Response({"detail":"Your password matches the other portal.", "suggested_role":other.role},status=403)
        return Response({"detail":"Email or password is incorrect."},status=401)
    if request.data.get("role") and request.data["role"] != user.role: return Response({"detail":"This account belongs to the other portal."},status=403)
    return Response({"user":_public_user(user), "access_token":issue_access_token(user)})

@api_view(["GET"])
@permission_classes([AllowAny])
def auth_me(request):
    if isinstance(request.user, StaffUser) and request.user.is_active:
        return Response({"user":_public_user(request.user)})
    return Response({"detail":"Sign in to access this workspace."},status=401)

@api_view(["POST"])
@permission_classes([AllowAny])
def auth_logout(request):
    return Response({"ok":True})

@api_view(["GET"])
def dashboard(request): return Response(_dashboard(request.user.store))

@api_view(["GET"])
@permission_classes([AllowAny])
def stores(request):
    return Response(StoreSerializer(Store.objects.order_by("name"), many=True).data)

@api_view(["GET", "PATCH"])
def store_settings(request):
    store=request.user.store
    if request.method == "GET": return Response(StoreSerializer(store).data)
    serializer=StoreSerializer(store, data=request.data, partial=True)
    if not serializer.is_valid(): return Response(serializer.errors,status=400)
    serializer.save()
    return Response(serializer.data)

@api_view(["POST"])
def store_invite(request):
    code=secrets.token_urlsafe(24)
    request.user.store.invite_hash=make_password(code)
    request.user.store.save(update_fields=["invite_hash"])
    return Response({"invite_code":code, "store_slug":request.user.store.slug})

@api_view(["POST"])
@permission_classes([HasAccount])
def select_store(request):
    store=Store.objects.filter(slug=request.data.get("slug")).first()
    if not store: return Response({"detail":"Store not found."},status=404)
    if request.user.role == "staff" and not request.user.stores.filter(pk=store.pk).exists():
        return Response({"detail":"You do not have access to this store."},status=403)
    request.user.store=store; request.user.save(update_fields=["store"])
    return Response({"user":_public_user(request.user)})

@api_view(["POST"])
def join_store(request):
    store=Store.objects.filter(slug=request.data.get("slug")).first()
    if not store or not store.invite_hash or not check_password(str(request.data.get("invite_code") or ""), store.invite_hash):
        return Response({"detail":"Invalid store invitation."},status=403)
    request.user.stores.add(store); request.user.store=store; request.user.save(update_fields=["store"])
    return Response({"user":_public_user(request.user)})

@api_view(["POST"])
def create_store(request):
    serializer=StoreSerializer(data={k:request.data.get(k) for k in ("name","store_type","currency","logo_url") if k in request.data})
    if not serializer.is_valid(): return Response(serializer.errors,status=400)
    from django.utils.text import slugify
    with transaction.atomic():
        store=serializer.save(slug=(slugify(serializer.validated_data["name"])[:120] or "store")+"-"+secrets.token_hex(4))
        request.user.stores.add(store); request.user.store=store; request.user.save(update_fields=["store"])
    return Response({"user":_public_user(request.user)},status=201)

@api_view(["GET"])
@permission_classes([HasAccount])
def catalog(request):
    from .pickup import expire_holds
    expire_holds(request.user.store)
    today = date.today()
    batches = list(Batch.objects.filter(product__store=request.user.store, disposed=False, quantity__gt=0, predicted_expiry__gte=today,
        printed_expiry__gte=today).order_by("predicted_expiry", "printed_expiry", "id")
        .values("id", "product_id", "quantity", "printed_expiry", "predicted_expiry", "markdown_percent"))
    ids = {b["product_id"] for b in batches}
    return Response({"store": StoreSerializer(request.user.store).data,
        "products": ProductSerializer(Product.objects.filter(store=request.user.store, id__in=ids).order_by("name"), many=True).data, "batches": batches})

@api_view(["POST"])
def simulate_temp(request):
    zone = str(request.data.get("zone", "ALL")).upper()
    terms = {"DAIRY": "dairy|milk|cheese|ghee|yogurt|fruit|vegetable|produce",
             "PRODUCE": "fruit|vegetable|produce", "MEAT": "meat|fish|poultry|seafood", "PHARMA": "pharma|medicine|medical|health"}
    if zone not in ("ALL", *terms): return Response({"detail":"Unknown storage zone."},status=400)
    try:
        offset = float(request.data.get("temp_offset", 0))
        if not -2 <= offset <= 10: raise ValueError("Offset must be between -2 and 10°C.")
    except (ValueError, TypeError) as exc: return Response({"detail":str(exc)},status=400)
    with transaction.atomic():
        for b in Batch.objects.filter(product__store=request.user.store, disposed=False, quantity__gt=0).select_related("product"):
            p=b.product
            if zone != "ALL" and not (re.search(terms[zone], f"{p.category} {p.name} {p.sku}", re.I) or (zone == "PHARMA" and p.sku.upper().startswith("MED-"))): continue
            if b.baseline_temp is None: b.baseline_temp=b.current_temp
            b.current_temp=round(b.baseline_temp + offset, 2)
            _recalc(b,p); b.save(update_fields=["baseline_temp","current_temp","predicted_expiry","status"])
    return Response(_dashboard(request.user.store))

@api_view(["POST"])
def reset_simulation(request):
    with transaction.atomic():
        for b in Batch.objects.filter(product__store=request.user.store, baseline_temp__isnull=False).select_related("product"):
            b.current_temp=b.baseline_temp; b.baseline_temp=None
            _recalc(b,b.product); b.save(update_fields=["baseline_temp","current_temp","predicted_expiry","status"])
    return Response(_dashboard(request.user.store))

@api_view(["GET", "POST"])
def products(request):
    if request.method == "GET": return Response(ProductSerializer(Product.objects.filter(store=request.user.store).order_by("name"), many=True).data)
    if Product.objects.filter(store=request.user.store, sku=str(request.data.get("sku", "")).strip().upper()).exists():
        return Response({"detail":"This SKU already exists in your store."},status=409)
    serializer = ProductSerializer(data=request.data)
    if serializer.is_valid():
        values=serializer.validated_data
        serializer.save(store=request.user.store, sku=values["sku"].strip().upper(),
            image_url=values.get("image_url") or resolve_image(values["name"], values["category"]))
        return Response(serializer.data, status=201)
    return Response(serializer.errors, status=400)

@api_view(["POST"])
@parser_classes([JSONParser, MultiPartParser, FormParser])
def product_photo(request, product_id):
    product=Product.objects.filter(pk=product_id, store=request.user.store).first()
    if not product: return Response({"detail":"Product not found."},status=404)
    upload=request.FILES.get("image")
    if upload:
        if upload.size > 5*1024*1024: return Response({"detail":"Photo must be under 5 MB."},status=413)
        try:
            from PIL import Image, ImageOps
            with Image.open(upload) as image:
                if image.width * image.height > 25_000_000: raise ValueError("Image dimensions are too large.")
                image=ImageOps.exif_transpose(image).convert("RGB")
                image.thumbnail((1200,1200))
                out=BytesIO(); image.save(out, format="JPEG", quality=82)
            product.photo_data="data:image/jpeg;base64,"+base64.b64encode(out.getvalue()).decode("ascii")
            product.image_url=""
        except (OSError, ValueError, Image.DecompressionBombError) as exc:
            return Response({"detail":f"Invalid image: {exc}"},status=400)
    else:
        from django.core.validators import URLValidator
        url=str(request.data.get("image_url") or "").strip()
        try:
            if len(url)>500: raise ValueError("URL exceeds 500 characters.")
            URLValidator(schemes=["http","https"])(url)
        except (ValidationError, ValueError):
            return Response({"detail":"Enter a valid HTTP or HTTPS image URL (up to 500 characters)."},status=400)
        product.image_url=url; product.photo_data=""
    product.save(update_fields=["image_url","photo_data"])
    return Response(ProductSerializer(product).data)

@api_view(["GET", "POST"])
def batches(request):
    if request.method == "GET":
        qs = Batch.objects.filter(product__store=request.user.store, disposed=False).order_by("predicted_expiry")
        if request.query_params.get("status"): qs = qs.filter(status=request.query_params["status"].lower())
        return Response(BatchSerializer(qs, many=True).data)
    data = request.data.copy()
    try:
        product = Product.objects.get(pk=data.get("product_id"), store=request.user.store)
        received = date.fromisoformat(str(data.get("received_date") or date.today().isoformat()))
        expiry = date.fromisoformat(str(data["printed_expiry"]))
        qty = int(data["quantity"]); temp = float(data.get("current_temp", product.optimal_temp))
        if qty <= 0 or received > date.today(): return Response({"detail": "Quantity must be positive and received_date cannot be in the future."}, status=422)
        obj = Batch(product=product, quantity=qty, received_date=received, printed_expiry=expiry,
            predicted_expiry=expiry, current_temp=temp, status="healthy")
        risk = _recalc(obj, product); obj.save()
        _log("STOCK_ADDED", product, obj, qty, qty, qty * product.base_price, "New shipment received", request)
        return Response(BatchSerializer(obj).data, status=201)
    except Product.DoesNotExist: return Response({"detail": "Product not found"}, status=404)
    except (KeyError, ValueError, TypeError) as exc: return Response({"detail": str(exc)}, status=422)

@api_view(["POST"])
def adjust_batch(request, batch_id):
    try:
        delta=int(request.data.get("delta")); reason=str(request.data.get("reason") or "").strip()
        if not delta or len(reason)<3: raise ValueError("Enter a non-zero unit change and a reason of at least 3 characters.")
    except (TypeError,ValueError) as exc: return Response({"detail":str(exc)},status=422)
    with transaction.atomic():
        batch=Batch.objects.select_for_update().filter(pk=batch_id,product__store=request.user.store,disposed=False).select_related("product").first()
        if not batch: return Response({"detail":"Batch not found."},status=404)
        if batch.quantity + delta < 0: return Response({"detail":"Adjustment cannot make stock negative."},status=422)
        batch.quantity+=delta; _recalc(batch,batch.product); batch.save(update_fields=["quantity","predicted_expiry","status"])
        _log("STOCK_ADJUSTED",batch.product,batch,delta=delta,units=abs(delta),impact=delta*batch.product.base_price,
            details=reason,request=request)
    return Response({"batch":BatchSerializer(batch).data,"dashboard":_dashboard(request.user.store)})

@api_view(["POST"])
def apply_markdown(request):
    ids = request.data.get("batch_ids")
    qs = Batch.objects.filter(product__store=request.user.store, disposed=False).select_related("product")
    if ids: qs = qs.filter(id__in=ids)
    updates = []
    for b in qs:
        risk = _risk(b)
        if risk["status"] not in ("AT_RISK", "CRITICAL"): continue
        disc = int(risk["recommended_discount_percent"] or 20)
        if b.markdown_percent != disc:
            b.markdown_percent = disc; b.save(update_fields=["markdown_percent"])
            _log("MARKDOWN_APPLIED", b.product, b, 0, b.quantity, int(risk["estimated_waste_units"] * b.product.base_price * (1-disc/100)), f"{disc}% discount applied", request)
        updates.append({"batch_id": b.id, "discount_percent": disc, "status": risk["status"]})
    return Response({"updated_batches": updates, "count": len(updates), "dashboard": _dashboard(request.user.store)})

@api_view(["POST"])
def batch_markdown(request, batch_id):
    b = Batch.objects.filter(pk=batch_id, product__store=request.user.store, disposed=False).select_related("product").first()
    if not b: return Response({"detail": "Active batch not found."}, status=404)
    risk = _risk(b)
    if risk["status"] not in ("AT_RISK", "CRITICAL"): return Response({"detail": "This batch is not eligible for a markdown."}, status=409)
    disc = int(risk["recommended_discount_percent"] or 20)
    if b.markdown_percent is None:
        b.markdown_percent = disc; b.save(update_fields=["markdown_percent"])
        _log("MARKDOWN_APPLIED", b.product, b, units=b.quantity, impact=risk["estimated_waste_units"] * b.product.base_price * (1-disc/100), details=f"{disc}% discount applied to {b.quantity} units", request=request)
    return Response({"batch_id": b.id, "discount_percent": b.markdown_percent, "dashboard": _dashboard(request.user.store)})

@api_view(["POST"])
def dispose_batch(request, batch_id):
    b = Batch.objects.filter(pk=batch_id, product__store=request.user.store, disposed=False).select_related("product").first()
    if not b: return Response({"detail": "Active batch not found."}, status=404)
    if b.predicted_expiry > date.today() and b.printed_expiry > date.today(): return Response({"detail": "This batch has not reached its expiry date."}, status=409)
    units=b.quantity; b.quantity=0; b.disposed=True; b.save(update_fields=["quantity", "disposed"])
    _log("BATCH_EXPIRED_DISPOSED", b.product, b, -units, units, units*b.product.base_price, "Expired stock removed from sellable inventory", request)
    return Response({"disposed_units": units, "dashboard": _dashboard(request.user.store)})

@api_view(["DELETE"])
def delete_batch(request, batch_id):
    with transaction.atomic():
        batch=Batch.objects.select_for_update().filter(pk=batch_id, product__store=request.user.store).select_related("product").first()
        if not batch: return Response({"detail":"Batch not found in this store."},status=404)
        units=batch.quantity
        _log("BATCH_DELETED", batch.product, batch, delta=-units, units=units,
             details="Batch record deleted by staff", request=request)
        batch.delete()
    return Response({"deleted_batch_id":batch_id, "dashboard":_dashboard(request.user.store)})

@api_view(["GET"])
def product_detail(request, product_id):
    obj=Product.objects.filter(pk=product_id, store=request.user.store).first()
    return Response(ProductSerializer(obj).data) if obj else Response({"detail":"Product not found"}, status=404)

@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
def import_inventory_csv(request):
    upload=request.FILES.get("file")
    if not upload or not upload.name.lower().endswith(".csv"): return Response({"detail":"Upload a .csv inventory file."},status=400)
    try:
        raw = upload.read(5*1024*1024+1)
        if len(raw) > 5*1024*1024: return Response({"detail":"CSV exceeds the 5 MB upload limit."}, status=413)
        rows=list(csv.DictReader(StringIO(raw.decode("utf-8-sig"))))
        if not rows: return Response({"detail":"The CSV has no inventory rows."}, status=422)

        # Parse and validate the complete file before opening a transaction, so
        # one malformed row cannot leave a partially imported catalogue.
        parsed=[]
        from django.core.validators import URLValidator
        url_validator=URLValidator(schemes=["http", "https"])
        for n,row in enumerate(rows,start=2):
            data={str(k or "").strip().lower().replace(" ","_"):str(v or "").strip() for k,v in row.items()}
            sku=data.get("sku","").upper(); name=data.get("product_name") or data.get("product") or data.get("name")
            if not sku or not name: raise ValueError(f"Row {n}: SKU and product_name are required.")
            category=data.get("category") or "Uncategorized"; category_key=category.lower()
            default_temp=4 if any(term in category_key for term in ("fruit", "vegetable", "dairy", "meat", "produce")) else 20
            image=data.get("image_url") or data.get("product_image_url") or ""
            if len(image)>500: raise ValueError(f"Row {n}: Image URL exceeds 500 characters.")
            if image: url_validator(image)
            expiry=date.fromisoformat(data["printed_expiry"])
            received=date.fromisoformat(data.get("received_date") or min(date.today(),expiry).isoformat())
            qty=int(data["quantity"])
            if qty < 0: raise ValueError(f"Row {n}: Quantity cannot be negative.")
            prior=float(data.get("daily_demand_prior") or data.get("daily_demand_forecast") or 0)
            price=float(data.get("base_price") or data.get("unit_price") or 0)
            optimal=float(data.get("optimal_temp") or default_temp)
            temp=float(data.get("current_temp") or data.get("optimal_temp") or optimal)
            if min(prior,price) < 0: raise ValueError(f"Row {n}: Price and daily demand cannot be negative.")
            parsed.append({"row":n,"sku":sku,"name":name,"category":category,"image":image,"pack_size":data.get("pack_size") or data.get("unit_size") or data.get("size") or "",
                "key_details":data.get("key_details") or data.get("ingredients") or data.get("product_details") or "","expiry":expiry,
                "received":received,"quantity":qty,"prior":prior,"price":price,"optimal":optimal,"temp":temp,
                "dispensing":{"otc":"OTC","rx":"Rx"}.get((data.get("dispensing_class") or "").lower(),"")})

        store=request.user.store
        skip_existing=str(request.data.get("skip_existing", "")).lower() in ("1","true","yes")
        with transaction.atomic():
            product_map={p.sku:p for p in Product.objects.filter(store=store,sku__in={x["sku"] for x in parsed})}
            if skip_existing:
                parsed=[row for row in parsed if row["sku"] not in product_map]
            new_products=[]
            for row in parsed:
                p=product_map.get(row["sku"])
                if p is None:
                    p=Product(store=store,sku=row["sku"],name=row["name"],category=row["category"],base_price=row["price"],
                        optimal_temp=row["optimal"],baseline_daily_demand=row["prior"],dispensing_class=row["dispensing"],
                        image_url=row["image"] or resolve_image(row["name"],row["category"]),pack_size=row["pack_size"],key_details=row["key_details"])
                    product_map[row["sku"]]=p; new_products.append(p)
                else:
                    changed=[]
                    if row["prior"]>0 and p.baseline_daily_demand<=0: p.baseline_daily_demand=row["prior"]; changed.append("baseline_daily_demand")
                    if row["image"] and (p.image_url!=row["image"] or p.photo_data):
                        p.image_url=row["image"]; p.photo_data=""; changed.extend(("image_url","photo_data"))
                    elif not p.image_url and not p.photo_data: p.image_url=resolve_image(row["name"],row["category"]); changed.append("image_url")
                    if row["pack_size"] and p.pack_size != row["pack_size"]: p.pack_size=row["pack_size"]; changed.append("pack_size")
                    if row["key_details"] and p.key_details != row["key_details"]: p.key_details=row["key_details"]; changed.append("key_details")
                    if changed: p._import_update_fields=list(dict.fromkeys(changed))
            if new_products: Product.objects.bulk_create(new_products,batch_size=500)
            updates=[p for p in product_map.values() if getattr(p,"_import_update_fields",None)]
            for field in ("baseline_daily_demand","image_url","photo_data","pack_size","key_details"):
                field_rows=[p for p in updates if field in p._import_update_fields]
                if field_rows: Product.objects.bulk_update(field_rows,[field],batch_size=500)

            products_by_id={p.id:p for p in product_map.values()}
            ids=list(products_by_id)
            sales_by_product={pid:[] for pid in ids}
            for sale in SalesLog.objects.filter(product_id__in=ids).order_by("date").iterator():
                sales_by_product.setdefault(sale.product_id,[]).append(sale)
            # Existing FEFO stock is loaded once; subsequent imported batches
            # update this in-memory prior-stock map without per-row SQL queries.
            existing_by_product={pid:[] for pid in ids}
            for existing in Batch.objects.filter(product_id__in=ids,disposed=False,quantity__gt=0,
                    predicted_expiry__gte=date.today(),printed_expiry__gte=date.today()).only(
                        "id","product_id","quantity","predicted_expiry","printed_expiry").iterator():
                existing_by_product.setdefault(existing.product_id,[]).append(
                    ((existing.predicted_expiry,existing.printed_expiry,existing.id),existing.quantity))
            prepared=[]
            for row in parsed:
                p=product_map[row["sku"]]
                predicted=predict_effective_expiry(row["expiry"],row["received"],p.optimal_temp,row["temp"])
                prepared.append((p.id,predicted,row["expiry"],row["row"],p,row))
            prepared.sort(key=lambda item:(item[0],item[1],item[2],item[3]))
            imported_ahead={pid:0 for pid in ids}
            batch_rows=[]
            staff=request.user.full_name
            for _,predicted,_,_,p,row in prepared:
                b=Batch(product=p,quantity=row["quantity"],received_date=row["received"],printed_expiry=row["expiry"],
                    predicted_expiry=predicted,current_temp=row["temp"],status="healthy")
                current_key=(predicted,row["expiry"])
                prior_stock=(sum(qty for key,qty in existing_by_product.get(p.id,[]) if key[:2]<current_key)
                    + imported_ahead.get(p.id,0)) if predicted>=date.today() and row["expiry"]>=date.today() else 0
                risk=calculate_waste_risk(p.id,b.quantity,predicted,sales_by_product.get(p.id,[]),optimal_temp=p.optimal_temp,
                    current_temp=b.current_temp,printed_expiry=b.printed_expiry,baseline_daily_demand=p.baseline_daily_demand,prior_stock=prior_stock)
                b.status=risk["status"].lower(); batch_rows.append((b,p,row))
                if predicted>=date.today() and row["expiry"]>=date.today(): imported_ahead[p.id]=imported_ahead.get(p.id,0)+max(0,b.quantity)
            created_batches=[x[0] for x in batch_rows]
            if created_batches: Batch.objects.bulk_create(created_batches,batch_size=500)
            logs=[ActivityLog(store=store,user_id=request.user.id,staff_name=staff,action_type="STOCK_ADDED",product_id=p.id,
                product_name=p.name,sku=p.sku,batch_id=b.id,quantity_delta=row["quantity"],units_affected=row["quantity"],
                financial_impact=round(row["quantity"]*p.base_price,2),details="Imported from inventory CSV") for b,p,row in batch_rows]
            if logs: ActivityLog.objects.bulk_create(logs,batch_size=500)
        return Response({"created_batches":len(batch_rows),"dashboard":_dashboard(store)})
    except (UnicodeDecodeError, csv.Error, KeyError, ValueError, TypeError, ValidationError) as exc: return Response({"detail":str(exc)},status=422)

@api_view(["POST"])
def clear_store(request):
    if request.data.get("confirm") != "CLEAR ALL DATA": return Response({"detail":"Type \"CLEAR ALL DATA\" to confirm."},status=422)
    ActivityLog.objects.filter(store=request.user.store).delete(); SalesLog.objects.filter(product__store=request.user.store).delete(); Batch.objects.filter(product__store=request.user.store).delete(); Product.objects.filter(store=request.user.store).delete()
    return Response(_dashboard(request.user.store))

@api_view(["POST"])
def demo_store(request):
    if Product.objects.filter(store=request.user.store).exists(): return Response({"detail":"Sample data can only be loaded into an empty store."},status=409)
    call_command("seed_demo", store_id=request.user.store_id)
    return Response(_dashboard(request.user.store))

@api_view(["GET", "POST"])
@permission_classes([HasAccount])
def sales(request):
    from .pickup import expire_holds
    expire_holds(request.user.store)
    if request.user.role != "staff": return Response({"detail": "Use pickup reservations to place a customer order."}, status=403)
    if request.method == "GET":
        if request.user.role != "staff": return Response({"detail":"Staff access required."},status=403)
        days=max(1,min(365,int(request.query_params.get("days",30))))
        return Response(SalesLogSerializer(SalesLog.objects.filter(product__store=request.user.store, date__gte=date.today()-timedelta(days=days-1)).order_by("date"), many=True).data)
    try:
        p=Product.objects.get(pk=request.data["product_id"], store=request.user.store); units=int(request.data["units_sold"]); sold=date.fromisoformat(str((request.data.get("date") if request.user.role == "staff" else None) or date.today()))
        if units < 1 or sold > date.today(): return Response({"detail":"Units must be positive and sale date cannot be in the future."}, status=422)
        with transaction.atomic():
            available=list(Batch.objects.select_for_update().filter(product=p, disposed=False, quantity__gt=0,
                predicted_expiry__gte=date.today(), printed_expiry__gte=date.today()).order_by("predicted_expiry","printed_expiry","id"))
            if sum(b.quantity for b in available) < units: return Response({"detail":"Not enough unexpired inventory for this sale."},status=409)
            left=units
            revenue=0
            for b in available:
                take=min(left,b.quantity); revenue += take * p.base_price * (1 - (b.markdown_percent or 0) / 100)
                b.quantity-=take; b.save(update_fields=["quantity"]); left-=take
                if not left: break
            if left: return Response({"detail":"Not enough on-hand inventory to record this sale."}, status=409)
            row=SalesLog.objects.create(product=p,units_sold=units,date=sold)
            _log("SALE_RECORDED",p,delta=-units,units=units,impact=revenue,details="Sale recorded",request=request)
        return Response({**SalesLogSerializer(row).data, "total":round(revenue, 2)},status=201)
    except Product.DoesNotExist: return Response({"detail":"Product not found"},status=404)
    except (KeyError,ValueError,TypeError) as exc: return Response({"detail":str(exc)},status=422)

def _history_queryset(request):
    qs=ActivityLog.objects.filter(store=request.user.store); action=request.query_params.get("action_type")
    if action and action.lower() not in ("all","all activity"): qs=qs.filter(action_type=action.upper())
    search=request.query_params.get("search")
    if search: qs=qs.filter(Q(product_name__icontains=search)|Q(sku__icontains=search)|Q(staff_name__icontains=search)|Q(details__icontains=search))
    start=request.query_params.get("start_date"); end=request.query_params.get("end_date")
    if start:
        try: qs=qs.filter(created_at__date__gte=date.fromisoformat(start))
        except ValueError: pass
    if end:
        try: qs=qs.filter(created_at__date__lte=date.fromisoformat(end))
        except ValueError: pass
    period=request.query_params.get("date_range","30d")
    if not start and period.endswith("d"):
        try: qs=qs.filter(created_at__gte=timezone.now()-timedelta(days=int(period[:-1])))
        except ValueError: pass
    return qs

@api_view(["GET"])
def history(request):
    all_rows=ActivityLog.objects.filter(store=request.user.store); rows=_history_queryset(request)
    summary={"total_sales_logged":sum(x.units_affected for x in all_rows.filter(action_type="SALE_RECORDED")),
        "units_marked_down":sum(x.units_affected for x in all_rows.filter(action_type="MARKDOWN_APPLIED")),
        "waste_prevented":round(sum(x.financial_impact for x in all_rows.filter(action_type="MARKDOWN_APPLIED")),2),
        "disposed_expired_units":sum(x.units_affected for x in all_rows.filter(action_type="BATCH_EXPIRED_DISPOSED"))}
    items=[{"id":x.id,"timestamp":x.created_at.isoformat(),"staff_name":x.staff_name,"action_type":x.action_type,"product_name":x.product_name,"sku":x.sku,"batch_id":x.batch_id,"quantity_delta":x.quantity_delta,"units_affected":x.units_affected,"financial_impact":x.financial_impact,"details":x.details} for x in rows]
    return Response({"items":items,"summary":summary})

@api_view(["GET"])
def history_export(request):
    out=StringIO(); w=csv.writer(out); w.writerow(["Timestamp","Staff","Action","Product","SKU","Batch ID","Quantity delta","Units affected","Financial impact","Details"])
    for x in _history_queryset(request): w.writerow([x.created_at.isoformat(),x.staff_name,x.action_type,x.product_name,x.sku,x.batch_id or "",x.quantity_delta,x.units_affected,f"{x.financial_impact:.2f}",x.details])
    response=HttpResponse(out.getvalue(),content_type="text/csv"); response["Content-Disposition"]='attachment; filename="freshstock-history.csv"'; return response

@api_view(["POST"])
def trigger_alerts(request):
    if request.user.role != "staff": return Response({"detail": "Staff access required."}, status=403)
    products=list(Product.objects.filter(store=request.user.store).order_by("name"))
    product_ids=[p.id for p in products]
    sales_by_product={pid:[] for pid in product_ids}
    for sale in SalesLog.objects.filter(product_id__in=product_ids).order_by("date").iterator():
        sales_by_product.setdefault(sale.product_id,[]).append(sale)
    batches=list(Batch.objects.filter(product__store=request.user.store, disposed=False).select_related("product").order_by("predicted_expiry","printed_expiry","id"))
    tags=[]; alerts=[]; stock={p.id:0 for p in products}; ahead={}
    for b in batches:
        p=b.product; stock[p.id]=stock.get(p.id,0)+b.quantity
        risk=_risk(b,sales_by_product.get(p.id,[]),ahead.get(p.id,0))
        if b.predicted_expiry>=date.today() and b.printed_expiry>=date.today(): ahead[p.id]=ahead.get(p.id,0)+max(0,b.quantity)
        level=risk["status"]
        if level not in ("AT_RISK","CRITICAL"): continue
        discount=int(risk["recommended_discount_percent"] or 20); expiry=b.predicted_expiry.isoformat(); days=max(0,int(risk["days_remaining"]))
        tags.append({"tag_id":f"batch-{b.id}","batch_id":b.id,"product_id":p.id,"sku":p.sku,"product_name":p.name,"quantity":b.quantity,"status":level,"predicted_expiry":expiry,"days_remaining":days,"discount_percent":discount,"original_price":p.base_price,"sale_price":round(p.base_price*(1-discount/100),2),"tag_text":f"{discount}% OFF · {p.name} · Batch #{b.id} · Use by {expiry}"})
        alerts.append({"batch_id":b.id,"product_name":p.name,"sku":p.sku,"quantity":b.quantity,"status":level,"predicted_expiry":expiry,"days_remaining":days,"discount_percent":discount,"estimated_waste_units":risk["estimated_waste_units"]})
    lines=[f"{x['status']}: {x['product_name']} (SKU {x['sku']}), batch #{x['batch_id']} — {x['quantity']} units, AI expiry {x['predicted_expiry']} ({x['days_remaining']} days), suggested {x['discount_percent']}% discount." for x in alerts]
    message="Freshstock near-expiry alert\n"+("\n".join(lines) if lines else "No at-risk or critical batches found.")
    staff_recipients=list(request.user.store.users.filter(is_active=True,role="staff").values_list("email",flat=True).distinct())
    notifications=[{"id":"manager-near-expiry","recipient_role":"store_manager","recipient_label":"Store staff","channels":["WhatsApp preview","Email"],"kind":"near_expiry","subject":f"{len(alerts)} batches need near-expiry attention","whatsapp":{"to":"SIMULATED_STORE_MANAGER","type":"text","text":message},"email":{"to":staff_recipients,"subject":f"Freshstock inventory action required — {request.user.store.name}","body":message},"simulated":True}]
    reorders=[]
    for p in products:
        h=sales_by_product.get(p.id,[]); avg=sum(x.units_sold for x in h)/max(1,len(h)); threshold=max(1,round(avg*14)); onhand=stock.get(p.id,0)
        if onhand<=threshold:
            qty=max(threshold*2-onhand,threshold); reorders.append({"product_id":p.id,"product_name":p.name,"sku":p.sku,"category":p.category,"on_hand_units":onhand,"avg_daily_sales":round(avg,1),"reorder_threshold":threshold,"recommended_reorder_units":qty})
            text=f"Reorder request: {p.name} (SKU {p.sku}) has {onhand} units on hand; 14-day reorder threshold is {threshold}. Suggested reorder: {qty} units."
            notifications.append({"id":f"supplier-reorder-{p.id}","recipient_role":"supplier","recipient_label":f"{p.category} reorder · included in staff email","channels":["WhatsApp preview","Email summary"],"kind":"low_stock_reorder","subject":f"Reorder request: {p.name} · {p.sku}","whatsapp":{"to":f"SIMULATED_SUPPLIER_{p.sku}","type":"text","text":text},"email":{"to":staff_recipients,"subject":f"Freshstock reorder review — {p.sku}","body":text},"simulated":True})
    email_delivery={"sent":False,"recipient_count":0,"reason":"not_requested"}
    if request.data.get("send_email") is True:
        email_delivery=send_staff_inventory_alert(request.user.store,staff_recipients,alerts,reorders)
    return Response({"triggered_at":timezone.localtime().isoformat(timespec="seconds"),"simulated":True,"email_delivery":email_delivery,"summary":{"at_risk_batches":len(alerts),"discount_tags":len(tags),"supplier_reorders":len(reorders),"notifications":len(notifications)},"discount_tags":tags,"near_expiry_batches":alerts,"reorder_alerts":reorders,"notifications":notifications})


@api_view(["POST"])
@permission_classes([AllowAny])
def scheduled_expiry_alerts(request):
    """Private scheduler endpoint; sends one email per store when batches expire today."""
    expected = getattr(settings, "EXPIRY_ALERT_CRON_TOKEN", "")
    supplied = request.headers.get("X-Expiry-Alert-Token", "")
    if not expected or not supplied or not secrets.compare_digest(expected, supplied):
        return Response({"detail": "Invalid scheduler credentials."}, status=status.HTTP_403_FORBIDDEN)
    return Response(send_expiry_due_alerts())

def _parse_expiry_date_text(value):
    value = value.strip()
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        pass
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y",
                "%m/%d/%Y", "%m-%d-%Y", "%m.%d.%Y", "%d/%m/%y", "%d-%m-%y",
                "%d-%b-%Y", "%d-%B-%Y", "%b %d, %Y", "%B %d, %Y", "%b %d %Y", "%B %d %Y",
                "%d %b %Y", "%d %B %Y", "%m/%Y", "%m-%Y"):
        try:
            parsed = datetime.strptime(value, fmt)
            if fmt in ("%m/%Y", "%m-%Y"):
                import calendar
                return date(parsed.year, parsed.month, calendar.monthrange(parsed.year, parsed.month)[1])
            return parsed.date()
        except ValueError:
            continue
    return None


def _extract_expiry_date(raw_text):
    match=re.search(r"(?:EXP(?:IRY)?(?:\s*DATE)?|BEST\s*BEFORE|USE\s*BY|BBE)\s*[:#-]?\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-/.]\d{4}|\d{1,2}[-\s][A-Za-z]{3,9}[-,\s]\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})",raw_text,re.I)
    return _parse_expiry_date_text(match.group(1)) if match else None


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
def scan_label(request):
    upload=request.FILES.get("file")
    if not upload: return Response({"detail":"Upload an image file."},status=400)
    if not (upload.content_type or "").lower().startswith("image/"):
        return Response({"detail":"Upload an image file (for example PNG or JPEG)."},status=415)
    try:
        from PIL import Image
        raw_bytes=upload.read(10*1024*1024+1)
        if not raw_bytes: return Response({"detail":"Uploaded image is empty."},status=400)
        if len(raw_bytes)>10*1024*1024: return Response({"detail":"Image exceeds the 10 MB upload limit."},status=413)
        image=Image.open(BytesIO(raw_bytes)).convert("RGB")
        if image.width*image.height>25_000_000: return Response({"detail":"Image dimensions exceed the 25 megapixel limit."},status=413)
        api_key=os.getenv("AI_API_KEY") or os.getenv("OPENAI_API_KEY")
        provider=os.getenv("AI_PROVIDER","openai").lower()
        if api_key and provider == "gemini":
            import httpx
            model=os.getenv("AI_VISION_MODEL","gemini-2.0-flash")
            response=httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",timeout=30,json={"contents":[{"parts":[{"text":"Extract product_name, sku, batch_number, quantity (integer), printed_expiry (ISO YYYY-MM-DD), and recommended_storage_temp (number Celsius) from the package image. Return JSON only; use null if unknown."},{"inline_data":{"mime_type":upload.content_type or "image/jpeg","data":base64.b64encode(raw_bytes).decode("ascii")}}]}],"generationConfig":{"responseMimeType":"application/json"}})
            response.raise_for_status(); fields=json.loads(response.json()["candidates"][0]["content"]["parts"][0]["text"])
            exp=fields.get("printed_expiry")
            parsed_expiry=_parse_expiry_date_text(str(exp)) if exp else None
            if parsed_expiry: exp=parsed_expiry.isoformat()
            return Response({"product_name":fields.get("product_name"),"sku":fields.get("sku"),"batch_number":fields.get("batch_number"),"quantity":fields.get("quantity"),"printed_expiry":exp,"expiry_date":exp,"recommended_storage_temp":fields.get("recommended_storage_temp"),"extraction_method":"gemini_vision"})
        if api_key:
            import httpx
            mime=upload.content_type or "image/jpeg"
            model=os.getenv("AI_VISION_MODEL",os.getenv("OPENAI_VISION_MODEL","gpt-4o-mini"))
            response=httpx.post("https://api.openai.com/v1/chat/completions",timeout=30,headers={"Authorization":f"Bearer {api_key}"},json={
                "model":model,"response_format":{"type":"json_object"},"messages":[{"role":"user","content":[
                    {"type":"text","text":"Extract product_name, sku, batch_number, quantity (integer), printed_expiry (ISO YYYY-MM-DD), and recommended_storage_temp (number Celsius) from this product package. Return JSON only; use null for fields not found."},
                    {"type":"image_url","image_url":{"url":f"data:{mime};base64,{base64.b64encode(raw_bytes).decode('ascii')}"}}]}]})
            response.raise_for_status(); fields=json.loads(response.json()["choices"][0]["message"]["content"])
            exp=fields.get("printed_expiry") or fields.get("expiry_date")
            parsed_expiry=_parse_expiry_date_text(str(exp)) if exp else None
            if parsed_expiry: exp=parsed_expiry.isoformat()
            return Response({"product_name":fields.get("product_name"),"sku":fields.get("sku"),"batch_number":fields.get("batch_number"),"quantity":fields.get("quantity"),"printed_expiry":exp,"expiry_date":exp,"recommended_storage_temp":fields.get("recommended_storage_temp"),"extraction_method":"openai_vision"})
        import pytesseract
        raw=pytesseract.image_to_string(image)
    except Exception as exc: return Response({"detail":"OCR could not read this image. Install Tesseract OCR and try again."},status=503)
    date_value=_extract_expiry_date(raw)
    qty=re.search(r"(?:QTY|QUANTITY)\s*[:#-]?\s*(\d+)",raw,re.I); batch=re.search(r"(?:BATCH|LOT)\s*[:#-]?\s*([A-Z0-9-]+)",raw,re.I)
    lines=[x.strip() for x in raw.splitlines() if x.strip()]
    sku_match=re.search(r"(?:SKU|ITEM\s*NO)\s*[:#-]?\s*([A-Z0-9-]+)",raw,re.I)
    temp_match=re.search(r"(?:STORE|STORAGE)\s*(?:AT|TEMP(?:ERATURE)?)?\s*[:#-]?\s*(-?\d+(?:\.\d+)?)\s*°?\s*C",raw,re.I)
    expiry_iso=date_value.isoformat() if date_value else None
    return Response({"product_name":lines[0] if lines else None,"sku":sku_match.group(1) if sku_match else None,"batch_number":batch.group(1) if batch else None,"quantity":int(qty.group(1)) if qty else None,"printed_expiry":expiry_iso,"expiry_date":expiry_iso,"recommended_storage_temp":float(temp_match.group(1)) if temp_match else None,"extraction_method":"local_ocr_fallback"})
