import random
from datetime import date, timedelta
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from inventory.models import Batch, Product, SalesLog, Store
from inventory.ai_engine import calculate_waste_risk, predict_effective_expiry

ITEMS = [
    ("DAI-001", "Whole milk 1 L", "Dairy", 2.49, 4, 22), ("DAI-002", "Greek yogurt 500 g", "Dairy", 4.79, 4, 18),
    ("PRD-001", "Baby spinach 150 g", "Produce", 3.29, 3, 14), ("PRD-002", "Strawberries 250 g", "Produce", 4.99, 3, 12),
    ("MEA-001", "Chicken breast 500 g", "Meat", 8.99, 2, 10), ("MEA-002", "Fresh salmon 2 fillets", "Seafood", 12.99, 2, 8),
    ("BAK-001", "Sourdough loaf", "Bakery", 5.49, 20, 16), ("PHR-001", "Insulin glargine pen", "Pharmacy", 34.99, 5, 9),
    ("PHR-002", "Amoxicillin oral suspension", "Pharmacy", 11.49, 20, 11), ("PHR-003", "Probiotic capsules 30 ct", "Pharmacy", 18.99, 20, 20),
]

class Command(BaseCommand):
    help = "Load optional sample inventory, batches, and 30 days of sales (only into an empty store)."
    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Allow loading when the store already contains products.")
        parser.add_argument("--store-id", type=int, default=None)
    @transaction.atomic
    def handle(self, *args, **options):
        store=Store.objects.filter(pk=options["store_id"]).first() if options["store_id"] else Store.objects.get(slug="default")
        if not store: raise CommandError("Store not found.")
        if Product.objects.filter(store=store).exists() and not options["force"]: raise CommandError("Store is not empty. Clear it first or pass --force.")
        random.seed(42); today=date.today()
        for sku,name,category,price,target,qty in ITEMS:
            p,_=Product.objects.get_or_create(store=store,sku=sku,defaults={"name":name,"category":category,"base_price":price,"optimal_temp":target})
            for n in range(30): SalesLog.objects.get_or_create(product=p,date=today-timedelta(days=29-n),defaults={"units_sold":random.randint(1,7)})
            for offset,quantity,temp_delta in ((3,qty,0),(18,max(4,qty//2),0.2),(1,max(3,qty//3),3.5)):
                received=today-timedelta(days=4); printed=today+timedelta(days=offset)
                pred=predict_effective_expiry(printed,received,p.optimal_temp,p.optimal_temp+temp_delta)
                b=Batch.objects.create(product=p,quantity=quantity,received_date=received,printed_expiry=printed,predicted_expiry=pred,current_temp=p.optimal_temp+temp_delta,status="healthy")
                b.status=calculate_waste_risk(p.id,quantity,pred,list(SalesLog.objects.filter(product=p).order_by("date")),optimal_temp=p.optimal_temp,current_temp=b.current_temp,printed_expiry=printed)["status"].lower(); b.save(update_fields=["status"])
        self.stdout.write(self.style.SUCCESS(f"Loaded demo inventory for {len(ITEMS)} products."))
