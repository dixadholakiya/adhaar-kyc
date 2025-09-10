from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Dict, Any, Optional, List
import uuid
import hashlib
import json
from datetime import datetime
import httpx

from models.database import (
    GovernmentService, KYCRequest, ServiceApproval,
    get_services_session, get_approval_session
)

app = FastAPI(title="Government Portal API", version="1.0.0")

# Mount static files for frontend
app.mount("/static", StaticFiles(directory="frontend"), name="static")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class KYCSubmission(BaseModel):
    did: str
    citizen_data: Dict[str, Any]

class ServiceSubmission(BaseModel):
    request_id: str
    citizen_did: str
    service_data: Dict[str, Any]

class KYCApproval(BaseModel):
    did: str
    status: str
    approved_by: str
    rejection_reason: Optional[str] = None

class ServiceApprovalRequest(BaseModel):
    request_id: str
    status: str
    approved_by: str

@app.get("/")
async def root():
    """Serve the government portal frontend"""
    return FileResponse("frontend/index.html")

@app.get("/api/health")
async def health():
    """Health check endpoint"""
    return {"message": "Government Portal API is running", "version": "1.0.0"}

@app.on_event("startup")
async def startup_event():
    """Initialize default government services with per-service DIDs"""
    from indy_client.indy_service import get_indy_service
    
    services_db = get_services_session()
    
    # Check if services already exist
    existing_services = services_db.query(GovernmentService).count()
    if existing_services == 0:
        # Initialize Indy service for DID creation
        indy_service = await get_indy_service()
        # Create default services
        default_services = [
            {
                "service_id": "passport",
                "service_name": "Passport Application",
                "description": "Apply for Indian passport",
                "requirements": {"documents": ["birth_certificate", "address_proof"]},
                "department": "Ministry of External Affairs",
                "processing_time": "30-45 days",
                "fees": "₹1,500"
            },
            {
                "service_id": "driving_license",
                "service_name": "Driving License",
                "description": "Apply for driving license",
                "requirements": {"documents": ["age_proof", "address_proof", "medical_certificate"]},
                "department": "Transport Department",
                "processing_time": "15-20 days",
                "fees": "₹500"
            },
            {
                "service_id": "pan_card",
                "service_name": "PAN Card Application",
                "description": "Apply for Permanent Account Number",
                "requirements": {"documents": ["identity_proof", "address_proof"]},
                "department": "Income Tax Department",
                "processing_time": "10-15 days",
                "fees": "₹110"
            },
            {
                "service_id": "voter_id",
                "service_name": "Voter ID Card",
                "description": "Apply for Voter ID card",
                "requirements": {"documents": ["age_proof", "address_proof"]},
                "department": "Election Commission",
                "processing_time": "30 days",
                "fees": "Free"
            }
        ]
        
        for service_data in default_services:
            # Generate unique hash for service
            service_hash = hashlib.sha256(
                json.dumps(service_data, sort_keys=True).encode()
            ).hexdigest()
            
            # Create DID for this service
            service_seed = f"service_{service_data['service_id']}_seed_000"
            service_did, service_verkey = await indy_service.create_and_store_did(service_seed)
            
            # Create DID Document for service
            service_did_document = await create_service_did_document(
                service_did, service_verkey, service_data
            )
            
            # Write DID Document to Indy ledger
            await indy_service.write_did_document(service_did, service_did_document)
            
            # Add DID information to service data
            service_data["service_did"] = service_did
            service_data["service_verkey"] = service_verkey
            service_data["service_did_document"] = service_did_document
            
            service = GovernmentService(
                service_hash=service_hash,
                **service_data
            )
            services_db.add(service)
        
        services_db.commit()
    
    services_db.close()

@app.get("/services")
async def get_services():
    """Get all available government services"""
    services_db = get_services_session()
    services = services_db.query(GovernmentService).filter(
        GovernmentService.is_active == True
    ).all()
    services_db.close()
    
    return {
        "services": [
            {
                "service_id": service.service_id,
                "service_name": service.service_name,
                "description": service.description,
                "requirements": service.requirements,
                "department": service.department,
                "processing_time": service.processing_time,
                "fees": service.fees,
                "service_hash": service.service_hash,
                "service_did": service.service_did,
                "service_did_document": service.service_did_document
            }
            for service in services
        ]
    }

@app.post("/kyc/submit")
async def submit_kyc_request(kyc_data: KYCSubmission):
    """Submit KYC request for approval"""
    try:
        approval_db = get_approval_session()
        
        # Check if KYC already exists
        existing = approval_db.query(KYCRequest).filter(
            KYCRequest.did == kyc_data.did
        ).first()
        
        if existing:
            approval_db.close()
            return {"success": True, "message": "KYC request already exists"}
        
        # Simulate Aadhaar verification
        aadhaar_verified = simulate_aadhaar_verification(kyc_data.citizen_data)
        
        kyc_request = KYCRequest(
            did=kyc_data.did,
            citizen_data=kyc_data.citizen_data,
            aadhaar_verified=aadhaar_verified,
            status="pending" if aadhaar_verified else "rejected"
        )
        
        approval_db.add(kyc_request)
        approval_db.commit()
        approval_db.close()
        
        return {
            "success": True,
            "message": "KYC request submitted",
            "aadhaar_verified": aadhaar_verified
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"KYC submission failed: {str(e)}")

@app.get("/kyc/requests")
async def get_kyc_requests():
    """Get all pending KYC requests"""
    approval_db = get_approval_session()
    requests = approval_db.query(KYCRequest).filter(
        KYCRequest.status == "pending"
    ).all()
    approval_db.close()
    
    return {
        "requests": [
            {
                "did": req.did,
                "citizen_data": req.citizen_data,
                "aadhaar_verified": req.aadhaar_verified,
                "status": req.status,
                "created_at": req.created_at.isoformat()
            }
            for req in requests
        ]
    }

@app.post("/kyc/approve")
async def approve_kyc(approval_data: KYCApproval):
    """Approve or reject KYC request"""
    try:
        approval_db = get_approval_session()
        
        kyc_request = approval_db.query(KYCRequest).filter(
            KYCRequest.did == approval_data.did
        ).first()
        
        if not kyc_request:
            approval_db.close()
            raise HTTPException(status_code=404, detail="KYC request not found")
        
        kyc_request.status = approval_data.status
        kyc_request.approved_by = approval_data.approved_by
        if approval_data.rejection_reason:
            kyc_request.rejection_reason = approval_data.rejection_reason
        kyc_request.updated_at = datetime.utcnow()
        
        approval_db.commit()
        approval_db.close()
        
        # Notify citizen portal
        await notify_citizen_kyc_status(approval_data.did, approval_data.status)
        
        return {"success": True, "message": f"KYC {approval_data.status}"}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"KYC approval failed: {str(e)}")

@app.post("/service-requests/submit")
async def submit_service_request(service_data: ServiceSubmission):
    """Submit service request for approval"""
    try:
        approval_db = get_approval_session()
        
        approval_id = str(uuid.uuid4())
        service_approval = ServiceApproval(
            approval_id=approval_id,
            request_id=service_data.request_id,
            citizen_did=service_data.citizen_did,
            service_id=service_data.service_data["service_id"],
            service_data=service_data.service_data,
            status="pending"
        )
        
        approval_db.add(service_approval)
        approval_db.commit()
        approval_db.close()
        
        return {
            "success": True,
            "approval_id": approval_id,
            "message": "Service request submitted for approval"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Service submission failed: {str(e)}")

@app.get("/service-requests")
async def get_service_requests():
    """Get all pending service requests"""
    approval_db = get_approval_session()
    requests = approval_db.query(ServiceApproval).filter(
        ServiceApproval.status == "pending"
    ).all()
    approval_db.close()
    
    return {
        "requests": [
            {
                "approval_id": req.approval_id,
                "request_id": req.request_id,
                "citizen_did": req.citizen_did,
                "service_id": req.service_id,
                "service_data": req.service_data,
                "status": req.status,
                "created_at": req.created_at.isoformat()
            }
            for req in requests
        ]
    }

@app.post("/service-requests/approve")
async def approve_service_request(approval_data: ServiceApprovalRequest):
    """Approve or reject service request"""
    try:
        approval_db = get_approval_session()
        
        service_request = approval_db.query(ServiceApproval).filter(
            ServiceApproval.request_id == approval_data.request_id
        ).first()
        
        if not service_request:
            approval_db.close()
            raise HTTPException(status_code=404, detail="Service request not found")
        
        service_request.status = approval_data.status
        service_request.approved_by = approval_data.approved_by
        service_request.updated_at = datetime.utcnow()
        
        # Generate verifiable credential if approved
        if approval_data.status == "approved":
            vc = create_verifiable_credential(service_request)
            service_request.verifiable_credential = vc
            
            # Generate approval hash for ledger
            approval_hash = hashlib.sha256(
                json.dumps(vc, sort_keys=True).encode()
            ).hexdigest()
            service_request.approval_hash = approval_hash
        
        approval_db.commit()
        approval_db.close()
        
        return {
            "success": True,
            "message": f"Service request {approval_data.status}",
            "verifiable_credential": service_request.verifiable_credential if approval_data.status == "approved" else None
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Service approval failed: {str(e)}")

def simulate_aadhaar_verification(citizen_data: Dict[str, Any]) -> bool:
    """Simulate Aadhaar eKYC verification"""
    # In a real implementation, this would connect to UIDAI services
    aadhaar_number = citizen_data.get("aadhaar_number", "")
    
    # Simple validation: 12 digits
    if len(aadhaar_number) == 12 and aadhaar_number.isdigit():
        # Simulate 90% success rate
        return hash(aadhaar_number) % 10 != 0
    
    return False

def create_verifiable_credential(service_request: ServiceApproval) -> Dict[str, Any]:
    """Create verifiable credential for approved service"""
    credential_id = str(uuid.uuid4())
    
    return {
        "@context": [
            "https://www.w3.org/2018/credentials/v1",
            "https://gov.in/credentials/v1"
        ],
        "id": f"https://gov.in/credentials/{credential_id}",
        "type": ["VerifiableCredential", "GovernmentServiceCredential"],
        "issuer": {
            "id": "did:gov:in:ministry",
            "name": "Government of India"
        },
        "issuanceDate": datetime.utcnow().isoformat() + "Z",
        "credentialSubject": {
            "id": service_request.citizen_did,
            "serviceId": service_request.service_id,
            "serviceData": service_request.service_data,
            "approvalId": service_request.approval_id,
            "approvedBy": service_request.approved_by
        },
        "proof": {
            "type": "RingLWESignature2023",
            "created": datetime.utcnow().isoformat() + "Z",
            "proofPurpose": "assertionMethod",
            "verificationMethod": "did:gov:in:ministry#key-1"
        }
    }

async def create_service_did_document(service_did: str, service_verkey: str, service_data: Dict[str, Any]) -> Dict[str, Any]:
    """Create DID Document for government service"""
    return {
        "@context": [
            "https://www.w3.org/ns/did/v1",
            "https://w3id.org/security/suites/ed25519-2020/v1",
            "https://gov.in/services/v1"
        ],
        "id": f"did:indy:sandbox:{service_did}",
        "verificationMethod": [{
            "id": f"did:indy:sandbox:{service_did}#key-1",
            "type": "Ed25519VerificationKey2020",
            "controller": f"did:indy:sandbox:{service_did}",
            "publicKeyBase58": service_verkey
        }],
        "authentication": [f"did:indy:sandbox:{service_did}#key-1"],
        "assertionMethod": [f"did:indy:sandbox:{service_did}#key-1"],
        "service": [{
            "id": f"did:indy:sandbox:{service_did}#service-endpoint",
            "type": "GovernmentService",
            "serviceEndpoint": "https://gov.in/services",
            "serviceName": service_data["service_name"],
            "serviceId": service_data["service_id"],
            "department": service_data["department"],
            "fees": service_data["fees"],
            "processingTime": service_data["processing_time"]
        }],
        "created": datetime.utcnow().isoformat() + "Z",
        "updated": datetime.utcnow().isoformat() + "Z"
    }

async def notify_citizen_kyc_status(did: str, status: str):
    """Notify citizen portal about KYC status update"""
    try:
        # This would be the citizen portal URL
        citizen_api_url = "http://citizen-api:8081"
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{citizen_api_url}/update-kyc-status",
                params={"did": did, "status": status}
            )
            return response.status_code == 200
    except Exception:
        return False

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8082)
