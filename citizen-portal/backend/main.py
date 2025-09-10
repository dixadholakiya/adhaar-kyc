from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Dict, Any, Optional, List
import uuid
import json
import os
from datetime import datetime
import httpx

from crypto.ring_lwe import RingLWE, create_did_document
from models.database import CitizenDID, ServiceRequest, get_session

app = FastAPI(title="Citizen Portal API", version="1.0.0")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Ring-LWE crypto
ring_lwe = RingLWE()

class CitizenRegistration(BaseModel):
    aadhaar_number: str
    citizen_name: str
    phone_number: str
    email: str
    address: str

class ServiceRequestModel(BaseModel):
    service_id: str
    service_name: str
    request_data: Dict[str, Any]


@app.get("/api/health")
async def health():
    """Health check endpoint"""
    return {"message": "Citizen Portal API is running", "version": "1.0.0"}

@app.post("/register")
async def register_citizen(citizen_data: CitizenRegistration):
    """Register a new citizen and generate DID using Ring-LWE"""
    try:
        db = get_session()
        
        # Check if citizen already exists
        existing = db.query(CitizenDID).filter(
            CitizenDID.aadhaar_number == citizen_data.aadhaar_number
        ).first()
        
        if existing:
            db.close()
            raise HTTPException(status_code=400, detail="Citizen already registered")
        
        # Generate Ring-LWE keypair
        public_key, private_key = ring_lwe.generate_keypair()
        
        # Prepare citizen data for DID generation
        did_input = {
            "citizen_name": citizen_data.citizen_name,
            "aadhaar_number": citizen_data.aadhaar_number,
            "timestamp": datetime.utcnow().isoformat()
        }
        
        # Generate DID using enhanced method
        did = ring_lwe.generate_did(public_key, did_input)
        
        # Generate signature for verification
        timestamp = did_input["timestamp"]
        signature = ring_lwe.generate_signature(
            citizen_data.citizen_name, 
            citizen_data.aadhaar_number, 
            timestamp
        )
        
        # Create enhanced DID Document with signature
        did_document = create_did_document(did, public_key, signature, timestamp)
        
        # Create wallet directory
        wallet_path = f"/data/wallet/{did.replace(':', '_')}"
        os.makedirs(wallet_path, exist_ok=True)
        
        # Store in database
        citizen_record = CitizenDID(
            did=did,
            aadhaar_number=citizen_data.aadhaar_number,
            citizen_name=citizen_data.citizen_name,
            phone_number=citizen_data.phone_number,
            email=citizen_data.email,
            public_key=public_key,
            private_key=private_key,
            did_document=did_document,
            wallet_path=wallet_path,
            kyc_status="pending"
        )
        
        db.add(citizen_record)
        db.commit()
        db.close()
        
        # Submit to government for KYC approval
        await submit_kyc_for_approval(did, citizen_data.dict())
        
        return {
            "success": True,
            "did": did,
            "did_document": did_document,
            "kyc_status": "pending",
            "message": "Citizen registered successfully. KYC approval pending."
        }
        
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"Registration error: {str(e)}")
        print(f"Full traceback: {error_details}")
        raise HTTPException(status_code=500, detail=f"Registration failed: {str(e)}")

@app.get("/citizen/{did}")
async def get_citizen_details(did: str):
    """Get citizen details by DID"""
    try:
        db = get_session()
        citizen = db.query(CitizenDID).filter(CitizenDID.did == did).first()
        db.close()
        
        if not citizen:
            raise HTTPException(status_code=404, detail="Citizen not found")
        
        return {
            "did": citizen.did,
            "citizen_name": citizen.citizen_name,
            "kyc_status": citizen.kyc_status,
            "did_document": citizen.did_document,
            "created_at": citizen.created_at.isoformat(),
            "updated_at": citizen.updated_at.isoformat()
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error retrieving citizen: {str(e)}")

@app.post("/request-service")
async def request_service(service_request: ServiceRequestModel, citizen_did: str):
    """Request a government service"""
    try:
        db = get_session()
        
        # Verify citizen exists and is KYC approved
        citizen = db.query(CitizenDID).filter(CitizenDID.did == citizen_did).first()
        if not citizen:
            db.close()
            raise HTTPException(status_code=404, detail="Citizen not found")
        
        if citizen.kyc_status != "approved":
            db.close()
            raise HTTPException(status_code=403, detail="KYC not approved")
        
        # Create service request
        request_id = str(uuid.uuid4())
        service_req = ServiceRequest(
            request_id=request_id,
            citizen_did=citizen_did,
            service_id=service_request.service_id,
            service_name=service_request.service_name,
            request_data=service_request.request_data,
            status="pending"
        )
        
        db.add(service_req)
        db.commit()
        db.close()
        
        # Submit to government for approval
        await submit_service_request_to_government(request_id, citizen_did, service_request.dict())
        
        return {
            "success": True,
            "request_id": request_id,
            "status": "pending",
            "message": "Service request submitted successfully"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Service request failed: {str(e)}")

@app.get("/services")
async def get_available_services():
    """Get list of available government services"""
    try:
        # Fetch from government API
        gov_api_url = os.getenv("GOV_API_URL", "http://government-api:8082")
        async with httpx.AsyncClient() as client:
            response = await client.get(f"{gov_api_url}/services")
            if response.status_code == 200:
                return response.json()
            else:
                return {"services": [], "message": "Unable to fetch services"}
    except Exception as e:
        return {"services": [], "error": str(e)}

@app.get("/citizen/{did}/requests")
async def get_citizen_requests(did: str):
    """Get all service requests for a citizen"""
    try:
        db = get_session()
        requests = db.query(ServiceRequest).filter(ServiceRequest.citizen_did == did).all()
        db.close()
        
        return {
            "requests": [
                {
                    "request_id": req.request_id,
                    "service_name": req.service_name,
                    "status": req.status,
                    "created_at": req.created_at.isoformat(),
                    "verifiable_credential": req.verifiable_credential
                }
                for req in requests
            ]
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error retrieving requests: {str(e)}")

async def submit_kyc_for_approval(did: str, citizen_data: Dict[str, Any]):
    """Submit KYC to government for approval"""
    try:
        gov_api_url = os.getenv("GOV_API_URL", "http://government-api:8082")
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{gov_api_url}/kyc/submit",
                json={"did": did, "citizen_data": citizen_data}
            )
            return response.status_code == 200
    except Exception:
        return False

async def submit_service_request_to_government(request_id: str, citizen_did: str, service_data: Dict[str, Any]):
    """Submit service request to government for approval"""
    try:
        gov_api_url = os.getenv("GOV_API_URL", "http://government-api:8082")
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{gov_api_url}/service-requests/submit",
                json={
                    "request_id": request_id,
                    "citizen_did": citizen_did,
                    "service_data": service_data
                }
            )
            return response.status_code == 200
    except Exception:
        return False

@app.post("/update-kyc-status")
async def update_kyc_status(did: str, status: str):
    """Update KYC status (called by government service)"""
    try:
        db = get_session()
        citizen = db.query(CitizenDID).filter(CitizenDID.did == did).first()
        
        if not citizen:
            db.close()
            raise HTTPException(status_code=404, detail="Citizen not found")
        
        citizen.kyc_status = status
        citizen.updated_at = datetime.utcnow()
        db.commit()
        db.close()
        
        return {"success": True, "message": f"KYC status updated to {status}"}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error updating KYC status: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8081)
