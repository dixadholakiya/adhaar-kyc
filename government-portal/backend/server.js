const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const axios = require('axios');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

// Import shared modules
const { createVerifiableCredential } = require('../../shared/crypto/ring-lwe');
const {
    initializeStorage,
    storeGovernmentService,
    storeKYCRequest,
    retrieveFromIPFS,
    getDIDFromLedger,
    updateCitizenKYCStatus,
    initializeDefaultServices,
    simulateAadhaarVerification,
    createVerifiableCredential: createVCInIPFS
} = require('../../shared/database/models');

const app = express();
const PORT = process.env.PORT || 8082;
const CITIZEN_API_URL = process.env.CITIZEN_API_URL || 'http://localhost:8081';

// Security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", CITIZEN_API_URL],
            fontSrc: ["'self'", "https://cdn.jsdelivr.net"]
        }
    }
}));

// CORS middleware
app.use(cors({
    origin: [
        'http://localhost:3000',
        'http://localhost:3006',
        'http://localhost:8080',
        process.env.FRONTEND_URL
    ].filter(Boolean),
    credentials: true
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static files for government portal frontend
app.use('/static', express.static(path.join(__dirname, '../frontend')));

// Request logging middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// In-memory storage for demo purposes (normally would be in IPFS with indexing)
let kycRequests = [];
let serviceRequests = [];
let governmentServices = [];

/**
 * Serve the government portal frontend
 */
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

/**
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'Government Portal API',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

/**
 * Initialize government services on startup
 */
async function initializeServices() {
    try {
        if (governmentServices.length === 0) {
            console.log('🏛️  Initializing default government services...');
            const services = await initializeDefaultServices();
            governmentServices = services;
            console.log(`✅ Initialized ${services.length} government services`);
        }
    } catch (error) {
        console.error('Error initializing services:', error);
        // Continue without default services
    }
}

/**
 * Get all available government services
 */
app.get('/services', async (req, res) => {
    try {
        // Return stored services or fetch from IPFS if needed
        const services = governmentServices.map(service => ({
            service_id: service.service_id,
            service_name: service.service_name,
            description: service.description,
            requirements: service.requirements,
            department: service.department,
            processing_time: service.processing_time,
            fees: service.fees,
            service_did: service.service_did,
            service_hash: crypto.createHash('sha256').update(JSON.stringify({
                service_id: service.service_id,
                service_name: service.service_name
            })).digest('hex')
        }));

        res.json({ services });
    } catch (error) {
        console.error('Error fetching services:', error);
        res.status(500).json({
            services: [],
            error: 'Failed to fetch services',
            message: error.message
        });
    }
});

/**
 * Submit KYC request for approval
 */
app.post('/kyc/submit', async (req, res) => {
    try {
        const { did, citizen_data } = req.body;

        if (!did || !citizen_data) {
            return res.status(400).json({ error: 'did and citizen_data are required' });
        }

        // Check if KYC already exists
        const existingKYC = kycRequests.find(req => req.did === did);
        if (existingKYC) {
            return res.json({
                success: true,
                message: 'KYC request already exists',
                status: existingKYC.status
            });
        }

        // Simulate Aadhaar verification
        const aadhaarVerified = simulateAadhaarVerification(citizen_data.aadhaar_number);

        // Create KYC request
        const kycRequest = {
            id: uuidv4(),
            did,
            citizen_data,
            aadhaar_verified: aadhaarVerified,
            status: aadhaarVerified ? 'pending' : 'rejected',
            created_at: new Date().toISOString(),
            rejection_reason: aadhaarVerified ? null : 'Aadhaar verification failed'
        };

        // Store in IPFS
        const storageResult = await storeKYCRequest(kycRequest);
        kycRequest.ipfs_hash = storageResult.ipfsHash;

        // Add to in-memory storage
        kycRequests.push(kycRequest);

        res.json({
            success: true,
            message: 'KYC request submitted',
            aadhaar_verified: aadhaarVerified,
            status: kycRequest.status,
            ipfs_hash: storageResult.ipfsHash
        });

    } catch (error) {
        console.error('KYC submission error:', error);
        res.status(500).json({
            error: 'KYC submission failed',
            message: error.message
        });
    }
});

/**
 * Get all pending KYC requests
 */
app.get('/kyc/requests', (req, res) => {
    try {
        const pendingRequests = kycRequests
            .filter(req => req.status === 'pending')
            .map(req => ({
                id: req.id,
                did: req.did,
                citizen_data: req.citizen_data,
                aadhaar_verified: req.aadhaar_verified,
                status: req.status,
                created_at: req.created_at,
                ipfs_hash: req.ipfs_hash
            }));

        res.json({ requests: pendingRequests });
    } catch (error) {
        console.error('Error fetching KYC requests:', error);
        res.status(500).json({
            requests: [],
            error: 'Failed to fetch KYC requests',
            message: error.message
        });
    }
});

/**
 * Approve or reject KYC request
 */
app.post('/kyc/approve', async (req, res) => {
    try {
        const { did, status, approved_by, rejection_reason } = req.body;

        if (!did || !status || !approved_by) {
            return res.status(400).json({ error: 'did, status, and approved_by are required' });
        }

        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'status must be approved or rejected' });
        }

        // Find KYC request
        const kycRequest = kycRequests.find(req => req.did === did);
        if (!kycRequest) {
            return res.status(404).json({ error: 'KYC request not found' });
        }

        // Update KYC request
        kycRequest.status = status;
        kycRequest.approved_by = approved_by;
        kycRequest.updated_at = new Date().toISOString();
        if (rejection_reason) {
            kycRequest.rejection_reason = rejection_reason;
        }

        // Update citizen data in IPFS via Indy ledger
        await updateCitizenKYCStatus(did, status, approved_by);

        // Notify citizen portal
        try {
            await axios.post(`${CITIZEN_API_URL}/update-kyc-status`, null, {
                params: { did, status }
            });
        } catch (notifyError) {
            console.warn('Failed to notify citizen portal:', notifyError.message);
        }

        res.json({
            success: true,
            message: `KYC ${status}`,
            did,
            status,
            approved_by
        });

    } catch (error) {
        console.error('KYC approval error:', error);
        res.status(500).json({
            error: 'KYC approval failed',
            message: error.message
        });
    }
});

/**
 * Submit service request for approval
 */
app.post('/service-requests/submit', async (req, res) => {
    try {
        const { request_id, citizen_did, service_data } = req.body;

        if (!request_id || !citizen_did || !service_data) {
            return res.status(400).json({ error: 'request_id, citizen_did, and service_data are required' });
        }

        // Create service approval request
        const serviceApproval = {
            approval_id: uuidv4(),
            request_id,
            citizen_did,
            service_id: service_data.service_id,
            service_data,
            status: 'pending',
            created_at: new Date().toISOString()
        };

        // Add to in-memory storage
        serviceRequests.push(serviceApproval);

        res.json({
            success: true,
            approval_id: serviceApproval.approval_id,
            message: 'Service request submitted for approval'
        });

    } catch (error) {
        console.error('Service submission error:', error);
        res.status(500).json({
            error: 'Service submission failed',
            message: error.message
        });
    }
});

/**
 * Get all pending service requests
 */
app.get('/service-requests', (req, res) => {
    try {
        const pendingRequests = serviceRequests
            .filter(req => req.status === 'pending')
            .map(req => ({
                approval_id: req.approval_id,
                request_id: req.request_id,
                citizen_did: req.citizen_did,
                service_id: req.service_id,
                service_data: req.service_data,
                status: req.status,
                created_at: req.created_at
            }));

        res.json({ requests: pendingRequests });
    } catch (error) {
        console.error('Error fetching service requests:', error);
        res.status(500).json({
            requests: [],
            error: 'Failed to fetch service requests',
            message: error.message
        });
    }
});

/**
 * Approve or reject service request
 */
app.post('/service-requests/approve', async (req, res) => {
    try {
        const { request_id, status, approved_by } = req.body;

        if (!request_id || !status || !approved_by) {
            return res.status(400).json({ error: 'request_id, status, and approved_by are required' });
        }

        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'status must be approved or rejected' });
        }

        // Find service request
        const serviceRequest = serviceRequests.find(req => req.request_id === request_id);
        if (!serviceRequest) {
            return res.status(404).json({ error: 'Service request not found' });
        }

        // Update service request
        serviceRequest.status = status;
        serviceRequest.approved_by = approved_by;
        serviceRequest.updated_at = new Date().toISOString();

        let verifiableCredential = null;

        // Generate verifiable credential if approved
        if (status === 'approved') {
            try {
                const issuerDid = 'did:gov:in:ministry';
                
                // Create verifiable credential using Ring-LWE
                const vcData = {
                    service_id: serviceRequest.service_id,
                    service_name: serviceRequest.service_data.service_name || serviceRequest.service_id,
                    request_data: serviceRequest.service_data,
                    approved_by,
                    approval_timestamp: new Date().toISOString()
                };

                verifiableCredential = createVerifiableCredential(
                    serviceRequest.citizen_did,
                    vcData,
                    issuerDid
                );

                // Store credential in IPFS
                const credentialResult = await createVCInIPFS(
                    vcData,
                    serviceRequest.citizen_did,
                    issuerDid
                );

                serviceRequest.verifiable_credential = verifiableCredential;
                serviceRequest.credential_ipfs_hash = credentialResult.credentialHash;

                // Generate approval hash for ledger
                const approvalHash = crypto.createHash('sha256')
                    .update(JSON.stringify(verifiableCredential))
                    .digest('hex');
                serviceRequest.approval_hash = approvalHash;

            } catch (vcError) {
                console.error('Error creating verifiable credential:', vcError);
                // Continue with approval even if VC creation fails
            }
        }

        res.json({
            success: true,
            message: `Service request ${status}`,
            request_id,
            status,
            approved_by,
            verifiable_credential: verifiableCredential,
            approval_hash: serviceRequest.approval_hash
        });

    } catch (error) {
        console.error('Service approval error:', error);
        res.status(500).json({
            error: 'Service approval failed',
            message: error.message
        });
    }
});

/**
 * Get all approved service requests with credentials
 */
app.get('/service-requests/approved', (req, res) => {
    try {
        const approvedRequests = serviceRequests
            .filter(req => req.status === 'approved')
            .map(req => ({
                approval_id: req.approval_id,
                request_id: req.request_id,
                citizen_did: req.citizen_did,
                service_id: req.service_id,
                service_data: req.service_data,
                status: req.status,
                approved_by: req.approved_by,
                verifiable_credential: req.verifiable_credential,
                approval_hash: req.approval_hash,
                created_at: req.created_at,
                updated_at: req.updated_at
            }));

        res.json({ requests: approvedRequests });
    } catch (error) {
        console.error('Error fetching approved requests:', error);
        res.status(500).json({
            requests: [],
            error: 'Failed to fetch approved requests',
            message: error.message
        });
    }
});

/**
 * Create a new government service
 */
app.post('/services/create', async (req, res) => {
    try {
        const { service_id, service_name, description, requirements, department, processing_time, fees } = req.body;

        if (!service_id || !service_name || !department) {
            return res.status(400).json({ error: 'service_id, service_name, and department are required' });
        }

        // Check if service already exists
        const existingService = governmentServices.find(s => s.service_id === service_id);
        if (existingService) {
            return res.status(400).json({ error: 'Service with this ID already exists' });
        }

        const serviceData = {
            service_id,
            service_name,
            description: description || '',
            requirements: requirements || {},
            department,
            processing_time: processing_time || 'Not specified',
            fees: fees || 'Not specified'
        };

        // Store service in IPFS and create DID
        const service = await storeGovernmentService(serviceData);
        
        // Add to in-memory storage
        governmentServices.push(service);

        res.json({
            success: true,
            service: {
                service_id: service.service_id,
                service_name: service.service_name,
                description: service.description,
                requirements: service.requirements,
                department: service.department,
                processing_time: service.processing_time,
                fees: service.fees,
                service_did: service.service_did,
                ipfs_hash: service.ipfsHash
            },
            message: 'Government service created successfully'
        });

    } catch (error) {
        console.error('Service creation error:', error);
        res.status(500).json({
            error: 'Service creation failed',
            message: error.message
        });
    }
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({
        error: 'Internal server error',
        message: err.message
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Route not found',
        path: req.path,
        method: req.method
    });
});

// Initialize storage and services, then start server
async function startServer() {
    try {
        console.log('🔧 Initializing IPFS and Indy storage...');
        await initializeStorage();
        console.log('✅ Storage initialized successfully');

        console.log('🏛️  Initializing government services...');
        await initializeServices();

        app.listen(PORT, '0.0.0.0', () => {
            console.log(`🏛️  Government Portal API running on port ${PORT}`);
            console.log(`📡 Citizen API: ${CITIZEN_API_URL}`);
            console.log(`🌐 API Endpoints: http://localhost:${PORT}`);
            console.log(`🌐 Frontend: http://localhost:${PORT}`);
            console.log(`💾 Storage: IPFS + Hyperledger Indy`);
            console.log('🔐 DID Management: Hyperledger Indy');
            console.log('📋 Verifiable Credentials: W3C Standard + Ring-LWE');
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down Government Portal API...');
    try {
        const { closeStorageConnections } = require('../../shared/database/models');
        await closeStorageConnections();
        console.log('✅ Storage connections closed');
        process.exit(0);
    } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
    }
});

// Start the server
startServer();
