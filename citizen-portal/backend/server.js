const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

// Import shared modules
const { RingLWE, createDIDDocument } = require('../../shared/crypto/ring-lwe');
const {
    initializeStorage,
    storeCitizenData,
    retrieveFromIPFS,
    storeServiceRequest,
    getDIDFromLedger,
    simulateAadhaarVerification
} = require('../../shared/database/models');

const app = express();
const PORT = process.env.PORT || 8081;
const GOV_API_URL = process.env.GOV_API_URL || 'http://localhost:8082';

// Initialize Ring-LWE crypto
const ringLWE = new RingLWE();

// Security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", GOV_API_URL]
        }
    }
}));

// CORS middleware
app.use(cors({
    origin: [
        'http://localhost:3000',
        'http://localhost:3005',
        'http://localhost:8080',
        process.env.FRONTEND_URL
    ].filter(Boolean),
    credentials: true
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

/**
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'Citizen Portal API',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

/**
 * Register a new citizen with DID using Ring-LWE and IPFS/Indy
 */
app.post('/register', async (req, res) => {
    try {
        const { aadhaar_number, citizen_name, phone_number, email, address } = req.body;

        // Validate required fields
        if (!aadhaar_number || !citizen_name || !phone_number || !email) {
            return res.status(400).json({
                error: 'Missing required fields: aadhaar_number, citizen_name, phone_number, email'
            });
        }

        // Validate Aadhaar number format
        if (!/^\d{12}$/.test(aadhaar_number)) {
            return res.status(400).json({
                error: 'Invalid Aadhaar number format. Must be 12 digits.'
            });
        }

        // Simulate Aadhaar verification
        const aadhaarVerified = simulateAadhaarVerification(aadhaar_number);
        if (!aadhaarVerified) {
            return res.status(400).json({
                error: 'Aadhaar verification failed. Please check your Aadhaar number.'
            });
        }

        // Generate Ring-LWE keypair
        const { publicKey, privateKey } = ringLWE.generateKeypair();

        // Prepare citizen data for DID generation
        const timestamp = new Date().toISOString();
        const didInput = {
            citizen_name,
            aadhaar_number,
            timestamp
        };

        // Generate DID using Ring-LWE
        const did = ringLWE.generateDID(publicKey, didInput);

        // Generate signature for verification
        const signature = ringLWE.generateSignature(
            citizen_name,
            aadhaar_number,
            timestamp,
            privateKey
        );

        // Create DID Document with signature
        const didDocument = createDIDDocument(did, publicKey, signature, timestamp);

        // Prepare citizen data for storage
        const citizenData = {
            did,
            aadhaar_number,
            citizen_name,
            phone_number,
            email,
            address: address || '',
            public_key: publicKey,
            private_key: privateKey,
            did_document: didDocument,
            kyc_status: 'pending',
            created_at: timestamp,
            updated_at: timestamp
        };

        // Store citizen data in IPFS and register DID on Indy ledger
        const storageResult = await storeCitizenData(citizenData);

        // Submit to government for KYC approval
        try {
            await axios.post(`${GOV_API_URL}/kyc/submit`, {
                did,
                citizen_data: {
                    aadhaar_number,
                    citizen_name,
                    phone_number,
                    email,
                    address
                }
            });
        } catch (govError) {
            console.warn('Failed to submit KYC to government:', govError.message);
            // Continue with registration even if government submission fails
        }

        res.json({
            success: true,
            did,
            did_document: didDocument,
            kyc_status: 'pending',
            ipfs_hash: storageResult.ipfsHash,
            indy_did: storageResult.did,
            indy_verkey: storageResult.verkey,
            message: 'Citizen registered successfully. KYC approval pending.'
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({
            error: 'Registration failed',
            message: error.message
        });
    }
});

/**
 * Get citizen details by DID
 */
app.get('/citizen/:did', async (req, res) => {
    try {
        const { did } = req.params;

        // Get DID data from Indy ledger
        const didData = await getDIDFromLedger(did);
        
        if (!didData) {
            return res.status(404).json({ error: 'Citizen not found' });
        }

        // Extract IPFS hash from DID document service endpoint
        const serviceEndpoint = didData.serviceEndpoint || didData.service?.[0]?.serviceEndpoint;
        const ipfsHash = serviceEndpoint?.replace('ipfs://', '');

        if (!ipfsHash) {
            return res.status(404).json({ error: 'Citizen data not found in IPFS' });
        }

        // Retrieve citizen data from IPFS
        const citizenData = await retrieveFromIPFS(ipfsHash);

        res.json({
            did: citizenData.did,
            citizen_name: citizenData.citizen_name,
            kyc_status: citizenData.kyc_status,
            did_document: citizenData.did_document,
            created_at: citizenData.created_at,
            updated_at: citizenData.updated_at
        });

    } catch (error) {
        console.error('Error retrieving citizen:', error);
        res.status(500).json({
            error: 'Error retrieving citizen',
            message: error.message
        });
    }
});

/**
 * Get available government services
 */
app.get('/services', async (req, res) => {
    try {
        const response = await axios.get(`${GOV_API_URL}/services`);
        res.json(response.data);
    } catch (error) {
        console.error('Services error:', error.message);
        res.json({
            services: [],
            error: 'Unable to fetch services',
            message: error.message
        });
    }
});

/**
 * Request a government service
 */
app.post('/request-service', async (req, res) => {
    try {
        const { citizen_did } = req.query;
        const { service_id, service_name, request_data } = req.body;

        if (!citizen_did) {
            return res.status(400).json({ error: 'citizen_did query parameter is required' });
        }

        if (!service_id || !service_name) {
            return res.status(400).json({ error: 'service_id and service_name are required' });
        }

        // Verify citizen exists and get KYC status
        const didData = await getDIDFromLedger(citizen_did);
        if (!didData) {
            return res.status(404).json({ error: 'Citizen not found' });
        }

        // Get citizen data from IPFS to check KYC status
        const serviceEndpoint = didData.serviceEndpoint || didData.service?.[0]?.serviceEndpoint;
        const ipfsHash = serviceEndpoint?.replace('ipfs://', '');
        
        if (ipfsHash) {
            const citizenData = await retrieveFromIPFS(ipfsHash);
            
            if (citizenData.kyc_status !== 'approved') {
                return res.status(403).json({
                    error: 'KYC not approved',
                    kyc_status: citizenData.kyc_status
                });
            }
        }

        // Create service request
        const requestId = uuidv4();
        const serviceRequestData = {
            request_id: requestId,
            citizen_did,
            service_id,
            service_name,
            request_data: request_data || {},
            status: 'pending',
            created_at: new Date().toISOString()
        };

        // Store service request in IPFS
        const storageResult = await storeServiceRequest(serviceRequestData);

        // Submit to government for approval
        try {
            await axios.post(`${GOV_API_URL}/service-requests/submit`, {
                request_id: requestId,
                citizen_did,
                service_data: {
                    service_id,
                    service_name,
                    request_data: request_data || {}
                }
            });
        } catch (govError) {
            console.warn('Failed to submit service request to government:', govError.message);
            // Continue with local storage even if government submission fails
        }

        res.json({
            success: true,
            request_id: requestId,
            status: 'pending',
            ipfs_hash: storageResult.ipfsHash,
            message: 'Service request submitted successfully'
        });

    } catch (error) {
        console.error('Service request error:', error);
        res.status(500).json({
            error: 'Service request failed',
            message: error.message
        });
    }
});

/**
 * Get all service requests for a citizen
 */
app.get('/citizen/:did/requests', async (req, res) => {
    try {
        const { did } = req.params;
        
        // For now, return empty array since we'd need to implement
        // IPFS indexing or use Indy ledger queries to find all requests
        // This would typically require additional indexing infrastructure
        
        res.json({
            requests: [],
            message: 'Request history feature requires additional indexing infrastructure'
        });

    } catch (error) {
        console.error('Error retrieving requests:', error);
        res.status(500).json({
            error: 'Error retrieving requests',
            message: error.message
        });
    }
});

/**
 * Update KYC status (called by government service)
 */
app.post('/update-kyc-status', async (req, res) => {
    try {
        const { did, status } = req.query;

        if (!did || !status) {
            return res.status(400).json({ error: 'did and status query parameters are required' });
        }

        if (!['pending', 'approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status. Must be: pending, approved, rejected' });
        }

        // Update citizen data in IPFS via Indy ledger
        const result = await updateCitizenKYCStatus(did, status, 'government-api');

        res.json({
            success: true,
            message: `KYC status updated to ${status}`,
            new_ipfs_hash: result.newIpfsHash
        });

    } catch (error) {
        console.error('Error updating KYC status:', error);
        res.status(500).json({
            error: 'Error updating KYC status',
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

// Initialize storage and start server
async function startServer() {
    try {
        console.log('🔧 Initializing IPFS and Indy storage...');
        await initializeStorage();
        console.log('✅ Storage initialized successfully');

        app.listen(PORT, '0.0.0.0', () => {
            console.log(`🇮🇳 Citizen Portal API running on port ${PORT}`);
            console.log(`📡 Government API: ${GOV_API_URL}`);
            console.log(`🌐 API Endpoints: http://localhost:${PORT}`);
            console.log(`💾 Storage: IPFS + Hyperledger Indy`);
            console.log('🔐 Crypto: Ring-LWE for DID generation');
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down Citizen Portal API...');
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
