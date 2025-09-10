# Indian Government DID Services Platform

A comprehensive platform implementing digital identity services for Indian citizens using Ring-LWE cryptography for DID generation and Hyperledger Indy-compatible ledger architecture.

## 🏗️ Architecture Overview

This platform consists of:

1. **Citizen Portal** (Port 8081) - Citizen registration, DID management, service requests
2. **Government Portal** (Port 8082) - KYC approval, service management, verifiable credentials
3. **Services Ledger** (Port 5433) - PostgreSQL database storing government services with unique hashes
4. **Approvals Ledger** (Port 5434) - PostgreSQL database storing all approvals and verifiable credentials

## 🔐 Key Features

### Ring-LWE Cryptography
- **DID Generation**: Uses Ring Learning with Errors algorithm for quantum-resistant DID creation
- **Key Management**: Secure public/private key pair generation
- **Digital Signatures**: Ring-LWE based signing for authenticity

### Multi-Ledger Architecture
- **Services Ledger**: Stores government services with unique hashes and DID associations
- **Approvals Ledger**: Records all KYC approvals and service approvals with verifiable credentials
- **Citizen Wallet**: Local storage for DID documents and private keys

### Government Services Integration
- **Aadhaar eKYC**: Simulated integration with Aadhaar verification
- **Service Catalog**: Passport, Driving License, PAN Card, Voter ID
- **Verifiable Credentials**: W3C compliant VCs for approved services

## 🚀 Quick Start

### Prerequisites
- Docker and Docker Compose
- 8GB+ RAM recommended
- 20GB+ disk space

### 1. Clone and Setup
```bash
git clone <repository-url>
cd indian-gov-did-services
```

### 2. Start the Platform
```bash
docker-compose up -d
```

### 3. Verify Services
```bash
# Check all services are running
docker-compose ps

# Check citizen portal
curl http://localhost:8081/

# Check government portal
curl http://localhost:8082/

# Check services ledger
docker-compose exec services-ledger psql -U services_user -d services_ledger -c "\\dt"

# Check approvals ledger
docker-compose exec approvals-ledger psql -U approvals_user -d approvals_ledger -c "\\dt"
```

## 📋 Complete User Flow

### Phase 1: Citizen Registration and DID Creation

1. **Citizen Registration**
   ```bash
   curl -X POST http://localhost:8081/register \
     -H "Content-Type: application/json" \
     -d '{
       "aadhaar_number": "123456789012",
       "citizen_name": "Raj Kumar",
       "phone_number": "+91-9876543210",
       "email": "raj.kumar@example.com",
       "address": "123 MG Road, Delhi"
     }'
   ```

2. **What Happens**:
   - Ring-LWE keypair generated
   - DID created using `did:ringlwe:gov:` scheme
   - DID Document created and stored in citizen wallet
   - KYC request submitted to government portal
   - Citizen record stored in local database

### Phase 2: Government KYC Approval

3. **Government Reviews KYC Requests**
   ```bash
   curl http://localhost:8082/kyc/requests
   ```

4. **Approve KYC**
   ```bash
   curl -X POST http://localhost:8082/kyc/approve \
     -H "Content-Type: application/json" \
     -d '{
       "did": "did:ringlwe:gov:ABC123...",
       "status": "approved",
       "approved_by": "Officer123"
     }'
   ```

5. **What Happens**:
   - Aadhaar verification simulated (90% success rate)
   - KYC status updated in approvals ledger
   - Citizen portal notified of approval
   - Citizen can now request services

### Phase 3: Service Discovery and Request

6. **Citizen Views Available Services**
   ```bash
   curl http://localhost:8081/services
   ```

7. **Request Government Service**
   ```bash
   curl -X POST "http://localhost:8081/request-service?citizen_did=did:ringlwe:gov:ABC123..." \
     -H "Content-Type: application/json" \
     -d '{
       "service_id": "passport",
       "service_name": "Passport Application",
       "request_data": {
         "service_id": "passport",
         "documents": ["birth_certificate", "address_proof"],
         "urgent": false
       }
     }'
   ```

8. **What Happens**:
   - Service request validated against citizen's KYC status
   - Request stored in citizen database
   - Request forwarded to government portal
   - Unique request ID generated

### Phase 4: Government Service Approval

9. **Government Reviews Service Requests**
   ```bash
   curl http://localhost:8082/service-requests
   ```

10. **Approve Service Request**
    ```bash
    curl -X POST http://localhost:8082/service-requests/approve \
      -H "Content-Type: application/json" \
      -d '{
        "request_id": "uuid-request-id",
        "status": "approved",
        "approved_by": "ServiceOfficer456"
      }'
    ```

11. **What Happens**:
    - Service request approved/rejected
    - Verifiable Credential (VC) generated for approved requests
    - Approval hash calculated and stored
    - VC contains citizen DID, service details, approval metadata
    - Record stored in approvals ledger

### Phase 5: Citizen Verification and Service Access

12. **Citizen Checks Request Status**
    ```bash
    curl http://localhost:8081/citizen/did:ringlwe:gov:ABC123.../requests
    ```

13. **Response Contains**:
    ```json
    {
      "requests": [
        {
          "request_id": "uuid",
          "service_name": "Passport Application",
          "status": "approved",
          "created_at": "2024-01-01T00:00:00",
          "verifiable_credential": {
            "@context": ["https://www.w3.org/2018/credentials/v1"],
            "id": "https://gov.in/credentials/uuid",
            "type": ["VerifiableCredential", "GovernmentServiceCredential"],
            "issuer": {
              "id": "did:gov:in:ministry",
              "name": "Government of India"
            },
            "credentialSubject": {
              "id": "did:ringlwe:gov:ABC123...",
              "serviceId": "passport",
              "approvalId": "approval-uuid"
            }
          }
        }
      ]
    }
    ```

## 🗂️ Database Schemas

### Services Ledger (PostgreSQL)
```sql
-- Government Services Table
CREATE TABLE government_services (
    service_id VARCHAR PRIMARY KEY,
    service_name VARCHAR NOT NULL,
    description TEXT,
    requirements JSON,
    service_hash VARCHAR NOT NULL,  -- Unique hash
    department VARCHAR NOT NULL,
    processing_time VARCHAR,
    fees VARCHAR,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Approvals Ledger (PostgreSQL)
```sql
-- KYC Requests Table
CREATE TABLE kyc_requests (
    did VARCHAR PRIMARY KEY,
    citizen_data JSON NOT NULL,
    aadhaar_verified BOOLEAN DEFAULT FALSE,
    status VARCHAR DEFAULT 'pending',
    approved_by VARCHAR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Service Approvals Table
CREATE TABLE service_approvals (
    approval_id VARCHAR PRIMARY KEY,
    request_id VARCHAR NOT NULL,
    citizen_did VARCHAR NOT NULL,
    service_id VARCHAR NOT NULL,
    service_data JSON NOT NULL,
    status VARCHAR DEFAULT 'pending',
    verifiable_credential JSON,
    approved_by VARCHAR,
    approval_hash VARCHAR,  -- Hash for ledger integrity
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Citizen Database (PostgreSQL)
```sql
-- Citizen DIDs Table
CREATE TABLE citizen_dids (
    did VARCHAR PRIMARY KEY,
    aadhaar_number VARCHAR UNIQUE NOT NULL,
    citizen_name VARCHAR NOT NULL,
    public_key JSON NOT NULL,
    private_key JSON NOT NULL,  -- Encrypted in production
    did_document JSON NOT NULL,
    wallet_path VARCHAR NOT NULL,
    kyc_status VARCHAR DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Service Requests Table
CREATE TABLE service_requests (
    request_id VARCHAR PRIMARY KEY,
    citizen_did VARCHAR NOT NULL,
    service_id VARCHAR NOT NULL,
    service_name VARCHAR NOT NULL,
    request_data JSON NOT NULL,
    status VARCHAR DEFAULT 'pending',
    verifiable_credential JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## 🛠️ API Endpoints

### Citizen Portal (Port 8081)
- `POST /register` - Register new citizen with Ring-LWE DID
- `GET /citizen/{did}` - Get citizen details
- `POST /request-service` - Request government service
- `GET /services` - Get available services
- `GET /citizen/{did}/requests` - Get citizen's requests
- `POST /update-kyc-status` - Update KYC status (internal)

### Government Portal (Port 8082)
- `GET /services` - Get all government services
- `POST /kyc/submit` - Submit KYC for approval (internal)
- `GET /kyc/requests` - Get pending KYC requests
- `POST /kyc/approve` - Approve/reject KYC
- `POST /service-requests/submit` - Submit service request (internal)
- `GET /service-requests` - Get pending service requests
- `POST /service-requests/approve` - Approve/reject service request

## 🔍 Monitoring and Debugging

### Check Container Logs
```bash
# Citizen portal logs
docker-compose logs -f citizen-api

# Government portal logs
docker-compose logs -f government-api

# Database logs
docker-compose logs -f services-ledger
docker-compose logs -f approvals-ledger
```

### Database Access
```bash
# Access services ledger
docker-compose exec services-ledger psql -U services_user -d services_ledger

# Access approvals ledger
docker-compose exec approvals-ledger psql -U approvals_user -d approvals_ledger

# View tables
\dt
SELECT * FROM government_services;
SELECT * FROM kyc_requests;
SELECT * FROM service_approvals;
```

## 🔄 Development Workflow

### Making Changes
1. Modify source code in `citizen-portal/backend/` or `government-portal/backend/`
2. Rebuild containers: `docker-compose build`
3. Restart services: `docker-compose up -d`

### Adding New Services
1. Add service definition to government portal startup
2. Include service hash generation
3. Update service catalog

### Testing End-to-End Flow
```bash
# Complete test script
./test_complete_flow.sh
```

## 🏗️ Production Considerations

### Security Enhancements
- Encrypt private keys in database
- Implement proper authentication/authorization
- Use HTTPS/TLS encryption
- Secure database connections
- Implement rate limiting

### Scalability
- Use horizontal scaling with load balancers
- Implement database clustering
- Add caching layers (Redis)
- Use message queues for async processing

### Indy Integration
- Replace mock Indy with actual Hyperledger Indy network
- Implement proper pool genesis file
- Add wallet encryption
- Implement proper schema and credential definitions

## 🐛 Troubleshooting

### Common Issues

1. **Port Conflicts**
   - Ensure ports 8081, 8082, 5433, 5434 are free
   - Modify docker-compose.yml if needed

2. **Database Connection Issues**
   - Wait for databases to fully initialize (30-60 seconds)
   - Check container health: `docker-compose ps`

3. **Service Communication**
   - Verify internal Docker network connectivity
   - Check environment variables in containers

4. **Ring-LWE Errors**
   - Ensure NumPy is properly installed
   - Check cryptographic parameter compatibility

## 📊 Example Test Data

### Sample Citizen Registration
```json
{
  "aadhaar_number": "123456789012",
  "citizen_name": "Raj Kumar", 
  "phone_number": "+91-9876543210",
  "email": "raj.kumar@example.com",
  "address": "123 MG Road, Delhi"
}
```

### Sample Service Request
```json
{
  "service_id": "driving_license",
  "service_name": "Driving License",
  "request_data": {
    "service_id": "driving_license",
    "vehicle_class": "LMV",
    "documents": ["age_proof", "address_proof", "medical_certificate"],
    "test_center": "Delhi RTO"
  }
}
```

This platform provides a comprehensive foundation for government digital identity services with quantum-resistant cryptography and multi-ledger architecture. All approvals and services are properly recorded with verifiable credentials for maximum transparency and security.
