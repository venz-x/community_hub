import asyncio
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    DEFAULT_CITY,
    DEFAULT_JOB_EXPIRY_DAYS,
    JobPostStatus,
    PayUnit,
    UserRole,
    WorkerHubStatus,
)
from app.db.session import AsyncSessionLocal, engine
from app.models import Area, JobPost, User, WorkerHub

SEED_USER_SUB = "seed-placeholder-admin"

DHAKA_AREAS: list[tuple[str, str]] = [
    ("Badda", "badda"),
    ("Banani", "banani"),
    ("Bangsal", "bangsal"),
    ("Bhashantek", "bhashantek"),
    ("Bhatara", "bhatara"),
    ("Cantonment", "cantonment"),
    ("Chawkbazar", "chawkbazar"),
    ("Dakshinkhan", "dakshinkhan"),
    ("Darus Salam", "darus-salam"),
    ("Demra", "demra"),
    ("Dhanmondi", "dhanmondi"),
    ("Gendaria", "gendaria"),
    ("Gulshan", "gulshan"),
    ("Hatirjheel", "hatirjheel"),
    ("Hazaribagh", "hazaribagh"),
    ("Kadamtali", "kadamtali"),
    ("Kafrul", "kafrul"),
    ("Kalabagan", "kalabagan"),
    ("Kamrangirchar", "kamrangirchar"),
    ("Khilgaon", "khilgaon"),
    ("Khilkhet", "khilkhet"),
    ("Kotwali", "kotwali"),
    ("Mirpur", "mirpur"),
    ("Mohammadpur", "mohammadpur"),
    ("Motijheel", "motijheel"),
    ("Mugda", "mugda"),
    ("Pallabi", "pallabi"),
    ("Paltan", "paltan"),
    ("Ramna", "ramna"),
    ("Rampura", "rampura"),
    ("Rupnagar", "rupnagar"),
    ("Sabujbagh", "sabujbagh"),
    ("Shah Ali", "shah-ali"),
    ("Shahbag", "shahbag"),
    ("Shahjahanpur", "shahjahanpur"),
    ("Sher-e-Bangla Nagar", "sher-e-bangla-nagar"),
    ("Shyampur", "shyampur"),
    ("Sutrapur", "sutrapur"),
    ("Tejgaon", "tejgaon"),
    ("Tejgaon Industrial Area", "tejgaon-industrial-area"),
    ("Turag", "turag"),
    ("Uttara East", "uttara-east"),
    ("Uttara West", "uttara-west"),
    ("Uttarkhan", "uttarkhan"),
]

SAMPLE_WORKER_HUBS: list[dict] = [
    {
        "name": "[Sample] Mirpur 10 Construction & Moving Group",
        "area_slug": "mirpur",
        "landmark": "Near Mirpur 10 Gol Chattar, beside the metro pillar bus stop",
        "skills": ["Construction", "Moving / Loading", "Painting"],
        "approx_workers": 24,
        "usual_hours": "6:30 AM – 6:00 PM (Daily)",
        "coordinator_name": "Md. Rafiqul Islam",
        "coordinator_phone": "+8801700000001",
        "notes": "Experienced daily helpers for residential renovations and house shifting.",
    },
    {
        "name": "[Sample] Mohammadpur Town Hall Home Services Collective",
        "area_slug": "mohammadpur",
        "landmark": "Opposite Town Hall Kacha Bazar main gate",
        "skills": ["Plumbing", "Electrical", "Cleaning"],
        "approx_workers": 15,
        "usual_hours": "7:00 AM – 7:00 PM (Sat–Thu)",
        "coordinator_name": "Kamrul Hasan",
        "coordinator_phone": "+8801700000002",
        "notes": "Local technicians and cleaners available for half-day or full-day household jobs.",
    },
    {
        "name": "[Sample] Middle Badda Painting & Cleaning Team",
        "area_slug": "badda",
        "landmark": "Near Middle Badda Link Road footbridge",
        "skills": ["Painting", "Cleaning", "Domestic Help"],
        "approx_workers": 18,
        "usual_hours": "7:00 AM – 5:30 PM (Daily)",
        "coordinator_name": "Salma Akter",
        "coordinator_phone": "+8801700000003",
        "notes": "Reliable local worker group for apartment painting, deep cleaning, and kitchen prep.",
    },
    {
        "name": "[Sample] Tejgaon Farmgate Loading & Delivery Crew",
        "area_slug": "tejgaon",
        "landmark": "Beside Tejgaon College gate, Indira Road corner",
        "skills": ["Moving / Loading", "Delivery / Errands", "Other"],
        "approx_workers": 20,
        "usual_hours": "6:00 AM – 8:00 PM (Daily)",
        "coordinator_name": "Jahangir Alam",
        "coordinator_phone": "+8801700000004",
        "notes": "Available for office relocations, shop unloading, and local goods transport.",
    },
    {
        "name": "[Sample] Uttara Sector 7 Maintenance & Gardening Group",
        "area_slug": "uttara-east",
        "landmark": "Near Azampur Bus Stand, Road 12 entrance",
        "skills": ["Gardening", "Electrical", "Plumbing", "Cleaning"],
        "approx_workers": 12,
        "usual_hours": "7:30 AM – 6:00 PM (Sat–Thu)",
        "coordinator_name": "Abdul Karim",
        "coordinator_phone": "+8801700000005",
        "notes": "Rooftop garden upkeep, apartment maintenance, and plumbing/electrical repairs.",
    },
]

SAMPLE_JOB_POSTS: list[dict] = [
    {
        "title": "[Sample] Need 2 helpers for apartment shifting in Dhanmondi",
        "description": (
            "Looking for 2 strong, careful helpers to move household furniture and packed cartons "
            "from a 3rd-floor flat (no lift) to a pickup van and unload nearby."
        ),
        "category": "Moving / Loading",
        "area_slug": "dhanmondi",
        "landmark": "Near Satmasjid Road, Road 9/A",
        "pay_amount": 900,
        "pay_unit": PayUnit.DAY,
        "is_negotiable": True,
        "workers_needed": 2,
        "work_date_offset_days": 1,
        "contact_phone": "+8801800000001",
        "show_phone_publicly": False,
    },
    {
        "title": "[Sample] Full 3-room flat deep cleaning before family guests arrive",
        "description": (
            "Need thorough sweeping, mopping, kitchen tile degreasing, and bathroom scrubbing "
            "for a 1,250 sq ft apartment. Cleaning supplies will be provided."
        ),
        "category": "Cleaning",
        "area_slug": "banani",
        "landmark": "Road 11, Block F near playground",
        "pay_amount": 2500,
        "pay_unit": PayUnit.FIXED,
        "is_negotiable": False,
        "workers_needed": 2,
        "work_date_offset_days": 2,
        "contact_phone": "+8801800000002",
        "show_phone_publicly": True,
    },
    {
        "title": "[Sample] Kitchen sink leak and pipe fitting repair",
        "description": (
            "Water is leaking under the kitchen sink and one bathroom tap needs replacement. "
            "Please bring basic wrench and thread seal tape; replacement parts will be reimbursed."
        ),
        "category": "Plumbing",
        "area_slug": "mirpur",
        "landmark": "Mirpur 11, Avenue 5 near mosque",
        "pay_amount": 400,
        "pay_unit": PayUnit.HOUR,
        "is_negotiable": True,
        "workers_needed": 1,
        "work_date_offset_days": 1,
        "contact_phone": "+8801800000003",
        "show_phone_publicly": False,
    },
    {
        "title": "[Sample] Exterior boundary wall whitewash and touch-up",
        "description": (
            "Scraping loose paint, applying weather-coat primer, and two coats of white paint "
            "along a residential compound boundary wall. Paint and rollers provided."
        ),
        "category": "Painting",
        "area_slug": "uttara-west",
        "landmark": "Sector 11, Garib-E-Newaz Avenue side lane",
        "pay_amount": 1100,
        "pay_unit": PayUnit.DAY,
        "is_negotiable": False,
        "workers_needed": 3,
        "work_date_offset_days": 3,
        "contact_phone": "+8801800000004",
        "show_phone_publicly": False,
    },
    {
        "title": "[Sample] Ceiling fan installation and switchboard check",
        "description": (
            "Install 2 new ceiling fans and inspect a loose bedroom switchboard in a residential flat. "
            "Must have prior electrical safety experience and own tester/screwdriver set."
        ),
        "category": "Electrical",
        "area_slug": "mohammadpur",
        "landmark": "Tajmahal Road, near Eidgah field",
        "pay_amount": 1200,
        "pay_unit": PayUnit.FIXED,
        "is_negotiable": True,
        "workers_needed": 1,
        "work_date_offset_days": 2,
        "contact_phone": "+8801800000005",
        "show_phone_publicly": True,
    },
    {
        "title": "[Sample] Same-day office document pickup and parcel errands",
        "description": (
            "Need a dependable errand runner to deliver signed invoices and pick up stationery "
            "supplies between Motijheel and Paltan offices. Local transit fare covered separately."
        ),
        "category": "Delivery / Errands",
        "area_slug": "motijheel",
        "landmark": "Dilkusha Commercial Area, near Bangladesh Bank",
        "pay_amount": 250,
        "pay_unit": PayUnit.HOUR,
        "is_negotiable": False,
        "workers_needed": 1,
        "work_date_offset_days": 1,
        "contact_phone": "+8801800000006",
        "show_phone_publicly": False,
    },
]


async def seed_database(session: AsyncSession) -> dict[str, int]:
    # 1. Seed placeholder admin user
    seed_user = await session.scalar(
        select(User).where(User.google_sub == SEED_USER_SUB)
    )
    users_created = 0
    if seed_user is None:
        seed_user = User(
            google_sub=SEED_USER_SUB,
            email="seed-admin@example.local",
            name="Seed Admin (Non-loginable)",
            role=UserRole.ADMIN,
        )
        session.add(seed_user)
        await session.flush()
        users_created = 1

    # 2. Seed 44 Dhaka areas/thanas
    existing_areas_result = await session.scalars(
        select(Area).where(Area.city == DEFAULT_CITY)
    )
    area_by_slug: dict[str, Area] = {area.slug: area for area in existing_areas_result}
    areas_created = 0
    for area_name, area_slug in DHAKA_AREAS:
        if area_slug not in area_by_slug:
            area = Area(
                city=DEFAULT_CITY,
                name=area_name,
                slug=area_slug,
                is_active=True,
            )
            session.add(area)
            area_by_slug[area_slug] = area
            areas_created += 1
    await session.flush()

    # 3. Seed 5 sample Worker Hubs
    existing_hub_names = set(
        await session.scalars(
            select(WorkerHub.name).where(WorkerHub.created_by == seed_user.id)
        )
    )
    hubs_created = 0
    for hub_data in SAMPLE_WORKER_HUBS:
        if hub_data["name"] in existing_hub_names:
            continue
        area = area_by_slug[hub_data["area_slug"]]
        hub = WorkerHub(
            name=hub_data["name"],
            area_id=area.id,
            landmark=hub_data["landmark"],
            skills=list(hub_data["skills"]),
            approx_workers=hub_data["approx_workers"],
            usual_hours=hub_data["usual_hours"],
            coordinator_name=hub_data["coordinator_name"],
            coordinator_phone=hub_data["coordinator_phone"],
            notes=hub_data["notes"],
            status=WorkerHubStatus.ACTIVE,
            created_by=seed_user.id,
        )
        session.add(hub)
        hubs_created += 1

    # 4. Seed 6 sample Job Posts
    existing_job_titles = set(
        await session.scalars(
            select(JobPost.title).where(JobPost.author_id == seed_user.id)
        )
    )
    now = datetime.now(timezone.utc)
    today = date.today()
    jobs_created = 0
    for job_data in SAMPLE_JOB_POSTS:
        if job_data["title"] in existing_job_titles:
            continue
        area = area_by_slug[job_data["area_slug"]]
        job = JobPost(
            title=job_data["title"],
            description=job_data["description"],
            category=job_data["category"],
            area_id=area.id,
            landmark=job_data["landmark"],
            pay_amount=job_data["pay_amount"],
            pay_unit=job_data["pay_unit"],
            is_negotiable=job_data["is_negotiable"],
            workers_needed=job_data["workers_needed"],
            work_date=today + timedelta(days=job_data["work_date_offset_days"]),
            contact_phone=job_data["contact_phone"],
            show_phone_publicly=job_data["show_phone_publicly"],
            status=JobPostStatus.OPEN,
            expires_at=now + timedelta(days=DEFAULT_JOB_EXPIRY_DAYS),
            author_id=seed_user.id,
        )
        session.add(job)
        jobs_created += 1

    await session.commit()

    total_users = await session.scalar(select(func.count(User.id))) or 0
    total_areas = await session.scalar(select(func.count(Area.id))) or 0
    total_hubs = await session.scalar(select(func.count(WorkerHub.id))) or 0
    total_jobs = await session.scalar(select(func.count(JobPost.id))) or 0

    return {
        "users_created": users_created,
        "areas_created": areas_created,
        "hubs_created": hubs_created,
        "jobs_created": jobs_created,
        "total_users": total_users,
        "total_areas": total_areas,
        "total_hubs": total_hubs,
        "total_jobs": total_jobs,
    }


async def main() -> None:
    try:
        async with AsyncSessionLocal() as session:
            summary = await seed_database(session)
        print(
            "Seed complete | "
            f"inserted: users={summary['users_created']}, areas={summary['areas_created']}, "
            f"worker_hubs={summary['hubs_created']}, job_posts={summary['jobs_created']} | "
            f"totals: users={summary['total_users']}, areas={summary['total_areas']}, "
            f"worker_hubs={summary['total_hubs']}, job_posts={summary['total_jobs']}"
        )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
