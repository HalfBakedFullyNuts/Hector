"""Idempotent German demo data seeder for local development and manual QA.

Usage:
    python scripts/seed_dev_data.py
"""

import asyncio
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hector.auth.password import hash_password
from hector.config import get_settings
from hector.database import close_db, get_session_factory
from hector.models.audit_log import AuditLog
from hector.models.clinic import Clinic
from hector.models.clinic_staff import clinic_staff_association
from hector.models.dog_profile import BloodType, DogProfile, DogSex
from hector.models.donation_request import (
    BloodDonationRequest,
    RequestStatus,
    RequestUrgency,
)
from hector.models.donation_response import DonationResponse, ResponseStatus
from hector.models.email_log import EmailLog
from hector.models.user import User, UserRole


async def _get_or_create_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
    role: UserRole,
    city: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
) -> User:
    existing = await db.scalar(select(User).where(User.email == email))
    if existing is not None:
        return existing
    user = User(
        email=email,
        hashed_password=hash_password(password),
        role=role,
        is_active=True,
        is_verified=True,
        city=city,
        latitude=latitude,
        longitude=longitude,
    )
    db.add(user)
    await db.flush()
    return user


async def _get_or_create_clinic(
    db: AsyncSession,
    *,
    staff: User,
    name: str,
    address: str,
    city: str,
    postal_code: str,
    phone: str,
    email: str,
    latitude: float,
    longitude: float,
    is_approved: bool,
) -> Clinic:
    existing = await db.scalar(select(Clinic).where(Clinic.email == email))
    if existing is not None:
        return existing
    clinic = Clinic(
        name=name,
        address=address,
        city=city,
        postal_code=postal_code,
        phone=phone,
        email=email,
        latitude=latitude,
        longitude=longitude,
        is_approved=is_approved,
        is_active=True,
    )
    db.add(clinic)
    await db.flush()
    await db.execute(
        clinic_staff_association.insert().values(user_id=staff.id, clinic_id=clinic.id)
    )
    return clinic


async def _get_or_create_dog(
    db: AsyncSession,
    *,
    owner: User,
    name: str,
    breed: str,
    date_of_birth: date,
    weight_kg: float,
    sex: DogSex,
    blood_type: BloodType,
    is_available: bool = True,
    last_donation_date: date | None = None,
    medical_notes: str | None = None,
) -> DogProfile:
    existing = await db.scalar(
        select(DogProfile).where(DogProfile.owner_id == owner.id, DogProfile.name == name)
    )
    if existing is not None:
        return existing
    dog = DogProfile(
        owner_id=owner.id,
        name=name,
        breed=breed,
        date_of_birth=date_of_birth,
        weight_kg=weight_kg,
        sex=sex,
        blood_type=blood_type,
        is_available_for_donation=is_available,
        is_active=True,
        last_donation_date=last_donation_date,
        medical_notes=medical_notes,
    )
    db.add(dog)
    await db.flush()
    return dog


async def seed() -> None:
    """Populate realistic German demo accounts, clinics, dogs, requests, and responses."""
    get_settings()
    factory = get_session_factory()
    now = datetime.now(UTC)
    today = date.today()

    try:
        async with factory() as db:
            # 1. Admin
            admin = await _get_or_create_user(
                db,
                email="admin@hector-demo.de",
                password="DemoAdmin123!",
                role=UserRole.ADMIN,
                city="Berlin",
            )

            # 2. Clinics (2 approved + 1 pending approval for admin testing)
            staff_berlin = await _get_or_create_user(
                db,
                email="klinik.berlin@hector-demo.de",
                password="DemoKlinik123!",
                role=UserRole.CLINIC_STAFF,
                city="Berlin",
            )
            clinic_berlin = await _get_or_create_clinic(
                db,
                staff=staff_berlin,
                name="Tierklinik Berlin-Mitte",
                address="Torstraße 112",
                city="Berlin",
                postal_code="10119",
                phone="+49 30 55501920",
                email="notaufnahme@tierklinik-berlin-mitte.de",
                latitude=52.5286,
                longitude=13.4018,
                is_approved=True,
            )

            staff_munich = await _get_or_create_user(
                db,
                email="klinik.muenchen@hector-demo.de",
                password="DemoKlinik123!",
                role=UserRole.CLINIC_STAFF,
                city="München",
            )
            clinic_munich = await _get_or_create_clinic(
                db,
                staff=staff_munich,
                name="Tierärztliche Klinik München-Nord",
                address="Leopoldstraße 204",
                city="München",
                postal_code="80804",
                phone="+49 89 55504810",
                email="kontakt@tierklinik-muenchen-nord.de",
                latitude=48.1746,
                longitude=11.5858,
                is_approved=True,
            )

            staff_hamburg = await _get_or_create_user(
                db,
                email="klinik.hamburg@hector-demo.de",
                password="DemoKlinik123!",
                role=UserRole.CLINIC_STAFF,
                city="Hamburg",
            )
            await _get_or_create_clinic(
                db,
                staff=staff_hamburg,
                name="Kleintierpraxis Hamburg-Eimsbüttel",
                address="Osterstraße 88",
                city="Hamburg",
                postal_code="20259",
                phone="+49 40 55507730",
                email="praxis@kleintier-eimsbuettel.de",
                latitude=53.5753,
                longitude=9.9519,
                is_approved=False,
            )

            # 3. Dog owners + 4 dogs
            owner_anna = await _get_or_create_user(
                db,
                email="anna.mueller@hector-demo.de",
                password="DemoHund123!",
                role=UserRole.DOG_OWNER,
                city="Berlin",
                latitude=52.5200,
                longitude=13.4050,
            )
            dog_bello = await _get_or_create_dog(
                db,
                owner=owner_anna,
                name="Bello",
                breed="Labrador Retriever",
                date_of_birth=today - timedelta(days=365 * 4),
                weight_kg=34.0,
                sex=DogSex.MALE,
                blood_type=BloodType.DEA_1_1_NEGATIVE,
                medical_notes="Regelmäßig geimpft, sehr ruhiger Charakter beim Tierarzt.",
            )
            dog_luna = await _get_or_create_dog(
                db,
                owner=owner_anna,
                name="Luna",
                breed="Golden Retriever",
                date_of_birth=today - timedelta(days=365 * 3),
                weight_kg=29.5,
                sex=DogSex.FEMALE,
                blood_type=BloodType.DEA_1_1_POSITIVE,
                medical_notes="Gesund, keine Vorerkrankungen.",
            )

            owner_markus = await _get_or_create_user(
                db,
                email="markus.weber@hector-demo.de",
                password="DemoHund123!",
                role=UserRole.DOG_OWNER,
                city="München",
                latitude=48.1351,
                longitude=11.5820,
            )
            dog_rocky = await _get_or_create_dog(
                db,
                owner=owner_markus,
                name="Rocky",
                breed="Deutscher Schäferhund",
                date_of_birth=today - timedelta(days=365 * 5),
                weight_kg=38.0,
                sex=DogSex.MALE,
                blood_type=BloodType.DEA_1_1_NEGATIVE,
                last_donation_date=today - timedelta(days=21),
                medical_notes=(
                    "Hat vor 3 Wochen gespendet (derzeit in der 8-Wochen-Erholungsphase)."
                ),
            )

            owner_sarah = await _get_or_create_user(
                db,
                email="sarah.klein@hector-demo.de",
                password="DemoHund123!",
                role=UserRole.DOG_OWNER,
                city="Hamburg",
                latitude=53.5511,
                longitude=9.9937,
            )
            await _get_or_create_dog(
                db,
                owner=owner_sarah,
                name="Balu",
                breed="Berner Sennenhund",
                date_of_birth=today - timedelta(days=365 * 4),
                weight_kg=42.0,
                sex=DogSex.MALE,
                blood_type=BloodType.DEA_1_1_POSITIVE,
                medical_notes="Erfahrener Blutspender, topfit.",
            )

            # 4. Seed requests only if none exist yet
            existing_req = await db.scalar(select(BloodDonationRequest).limit(1))
            if existing_req is None:
                req_critical = BloodDonationRequest(
                    clinic_id=clinic_berlin.id,
                    blood_type_needed=BloodType.DEA_1_1_NEGATIVE,
                    volume_ml=400,
                    urgency=RequestUrgency.CRITICAL,
                    status=RequestStatus.OPEN,
                    needed_by_date=now + timedelta(days=1),
                    patient_info=(
                        "Notfall-OP nach Verkehrsunfall (Mischling, 28 kg). "
                        "Dringend Universalspender gesucht."
                    ),
                )
                req_urgent = BloodDonationRequest(
                    clinic_id=clinic_berlin.id,
                    blood_type_needed=BloodType.DEA_1_1_POSITIVE,
                    volume_ml=300,
                    urgency=RequestUrgency.URGENT,
                    status=RequestStatus.OPEN,
                    needed_by_date=now + timedelta(days=3),
                    patient_info=(
                        "Immunhämolytische Anämie bei einer 6-jährigen Australian-Shepherd-Hündin."
                    ),
                )
                req_routine = BloodDonationRequest(
                    clinic_id=clinic_munich.id,
                    blood_type_needed=None,
                    volume_ml=250,
                    urgency=RequestUrgency.ROUTINE,
                    status=RequestStatus.OPEN,
                    needed_by_date=now + timedelta(days=10),
                    patient_info=(
                        "Geplante Milz-Operation nächste Woche – "
                        "Blutkonserve als Vorsichtsmaßnahme."
                    ),
                )
                req_fulfilled = BloodDonationRequest(
                    clinic_id=clinic_munich.id,
                    blood_type_needed=BloodType.DEA_1_1_NEGATIVE,
                    volume_ml=350,
                    urgency=RequestUrgency.URGENT,
                    status=RequestStatus.FULFILLED,
                    needed_by_date=now - timedelta(days=20),
                    patient_info="Erfolgreiche Transfusion nach Magendrehung – Patient wohlauf.",
                )
                db.add_all([req_critical, req_urgent, req_routine, req_fulfilled])
                await db.flush()

                # Seed responses
                db.add_all(
                    [
                        DonationResponse(
                            request_id=req_urgent.id,
                            dog_id=dog_luna.id,
                            owner_id=owner_anna.id,
                            status=ResponseStatus.ACCEPTED,
                            response_message=(
                                "Wir können heute Nachmittag ab 15 Uhr in der Klinik sein."
                            ),
                        ),
                        DonationResponse(
                            request_id=req_fulfilled.id,
                            dog_id=dog_rocky.id,
                            owner_id=owner_markus.id,
                            status=ResponseStatus.COMPLETED,
                            response_message="Sofort einsatzbereit!",
                        ),
                        DonationResponse(
                            request_id=req_routine.id,
                            dog_id=dog_bello.id,
                            owner_id=owner_anna.id,
                            status=ResponseStatus.DECLINED,
                            response_message="Leider sind wir in Berlin und nicht in München.",
                        ),
                    ]
                )

                # Seed audit log entries
                db.add_all(
                    [
                        AuditLog(
                            actor_user_id=admin.id,
                            action="clinic.approve",
                            target_type="clinic",
                            target_id=str(clinic_berlin.id),
                            details={"notes": "Tierärztliche Zulassung geprüft und bestätigt."},
                        ),
                        AuditLog(
                            actor_user_id=admin.id,
                            action="clinic.approve",
                            target_type="clinic",
                            target_id=str(clinic_munich.id),
                            details={"notes": "Klinikdaten telefonisch verifiziert."},
                        ),
                    ]
                )

                # Seed sample German email log entry
                db.add(
                    EmailLog(
                        recipient=owner_anna.email,
                        subject="Blutspende benötigt: Tierklinik Berlin-Mitte (Kritisch)",
                        body_text=(
                            "Guten Tag,\n\nTierklinik Berlin-Mitte in Berlin benötigt "
                            "eine Blutspende (400 ml, Dringlichkeit: Kritisch)."
                        ),
                        template="match_notification",
                        status="logged",
                        related_type="donation_request",
                        related_id=req_critical.id,
                    )
                )

            await db.commit()
            print("Demo-Daten erfolgreich in die lokale Datenbank eingespielt.")
    finally:
        await close_db()


if __name__ == "__main__":
    asyncio.run(seed())
