from sqlalchemy import create_engine, Column, String, DateTime, JSON, Boolean, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os
from datetime import datetime

Base = declarative_base()

class CitizenDID(Base):
    """Model for storing citizen DID information"""
    __tablename__ = "citizen_dids"
    
    did = Column(String, primary_key=True)
    aadhaar_number = Column(String, unique=True, nullable=False)
    citizen_name = Column(String, nullable=False)
    phone_number = Column(String, nullable=False)
    email = Column(String, nullable=False)
    public_key = Column(JSON, nullable=False)
    private_key = Column(JSON, nullable=False)  # Encrypted in production
    did_document = Column(JSON, nullable=False)
    wallet_path = Column(String, nullable=False)
    kyc_status = Column(String, default="pending")  # pending, approved, rejected
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ServiceRequest(Base):
    """Model for storing service requests"""
    __tablename__ = "service_requests"
    
    request_id = Column(String, primary_key=True)
    citizen_did = Column(String, nullable=False)
    service_id = Column(String, nullable=False)
    service_name = Column(String, nullable=False)
    request_data = Column(JSON, nullable=False)
    status = Column(String, default="pending")  # pending, approved, rejected
    verifiable_credential = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

# Database setup
def get_database_url():
    """Get database URL from environment or use default"""
    return os.getenv("LEDGER_DB_URL", "sqlite:///citizen_ledger.db")

def create_database():
    """Create database and tables"""
    engine = create_engine(get_database_url())
    Base.metadata.create_all(engine)
    return engine

def get_session():
    """Get database session"""
    engine = create_database()
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal()
