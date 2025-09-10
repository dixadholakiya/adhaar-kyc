from sqlalchemy import create_engine, Column, String, DateTime, JSON, Boolean, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os
from datetime import datetime

Base = declarative_base()

class GovernmentService(Base):
    """Model for storing government services"""
    __tablename__ = "government_services"
    
    service_id = Column(String, primary_key=True)
    service_name = Column(String, nullable=False)
    description = Column(Text)
    requirements = Column(JSON)
    service_hash = Column(String, nullable=False)  # Unique hash for service
    service_did = Column(String)  # DID for this service
    service_verkey = Column(String)  # Verification key for service DID
    service_did_document = Column(JSON)  # DID Document for service
    department = Column(String, nullable=False)
    processing_time = Column(String)
    fees = Column(String)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class KYCRequest(Base):
    """Model for storing KYC approval requests"""
    __tablename__ = "kyc_requests"
    
    did = Column(String, primary_key=True)
    citizen_data = Column(JSON, nullable=False)
    aadhaar_verified = Column(Boolean, default=False)
    status = Column(String, default="pending")  # pending, approved, rejected
    approved_by = Column(String)
    rejection_reason = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ServiceApproval(Base):
    """Model for storing service approvals"""
    __tablename__ = "service_approvals"
    
    approval_id = Column(String, primary_key=True)
    request_id = Column(String, nullable=False)
    citizen_did = Column(String, nullable=False)
    service_id = Column(String, nullable=False)
    service_data = Column(JSON, nullable=False)
    status = Column(String, default="pending")  # pending, approved, rejected
    verifiable_credential = Column(JSON)
    approved_by = Column(String)
    approval_hash = Column(String)  # Hash recorded on approval ledger
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

# Database setup functions
def get_services_database_url():
    """Get services database URL from environment"""
    return os.getenv("SERVICES_DB_URL", "sqlite:///services_ledger.db")

def get_approval_database_url():
    """Get approval database URL from environment"""
    return os.getenv("APPROVAL_DB_URL", "sqlite:///approval_ledger.db")

def create_services_database():
    """Create services database and tables"""
    engine = create_engine(get_services_database_url())
    # Only create GovernmentService table
    GovernmentService.__table__.create(engine, checkfirst=True)
    return engine

def create_approval_database():
    """Create approval database and tables"""
    engine = create_engine(get_approval_database_url())
    # Create KYC and ServiceApproval tables
    KYCRequest.__table__.create(engine, checkfirst=True)
    ServiceApproval.__table__.create(engine, checkfirst=True)
    return engine

def get_services_session():
    """Get services database session"""
    engine = create_services_database()
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal()

def get_approval_session():
    """Get approval database session"""
    engine = create_approval_database()
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal()
