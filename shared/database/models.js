const { create } = require('ipfs-http-client');
const indy = require('indy-sdk');
const fs = require('fs').promises;
const path = require('path');

// IPFS and Indy connections
let ipfsClient = null;
let indyPool = null;
let walletHandle = null;

/**
 * Initialize IPFS and Indy connections
 */
async function initializeStorage() {
    // Initialize IPFS client
    ipfsClient = create({
        host: process.env.IPFS_HOST || 'localhost',
        port: process.env.IPFS_PORT || 5001,
        protocol: 'http'
    });
    
    // Initialize Indy pool
    const poolName = process.env.INDY_POOL_NAME || 'sandbox';
    const genesisPath = process.env.INDY_GENESIS_PATH || '/tmp/pool_genesis.txn';
    
    try {
        // Create pool configuration
        const poolConfig = {
            genesis_txn: genesisPath
        };
        
        await indy.createPoolLedgerConfig(poolName, poolConfig);
    } catch (error) {
        // Pool might already exist
        console.log('Pool already exists or error creating:', error.message);
    }
    
    // Open pool
    indyPool = await indy.openPoolLedger(poolName, {});
    
    // Initialize wallet
    const walletName = process.env.INDY_WALLET_NAME || 'citizen_wallet';
    const walletKey = process.env.INDY_WALLET_KEY || 'wallet_key_123';
    
    try {
        await indy.createWallet(
            { id: walletName },
            { key: walletKey }
        );
    } catch (error) {
        // Wallet might already exist
        console.log('Wallet already exists or error creating:', error.message);
    }
    
    walletHandle = await indy.openWallet(
        { id: walletName },
        { key: walletKey }
    );
}

/**
 * IPFS Storage Functions
 */

/**
 * Store data in IPFS and return hash
 */
async function storeInIPFS(data) {
    try {
        const result = await ipfsClient.add(JSON.stringify(data));
        return result.cid.toString();
    } catch (error) {
        console.error('Error storing in IPFS:', error);
        throw error;
    }
}

/**
 * Retrieve data from IPFS using hash
 */
async function retrieveFromIPFS(hash) {
    try {
        const chunks = [];
        for await (const chunk of ipfsClient.cat(hash)) {
            chunks.push(chunk);
        }
        const data = Buffer.concat(chunks).toString();
        return JSON.parse(data);
    } catch (error) {
        console.error('Error retrieving from IPFS:', error);
        throw error;
    }
}

/**
 * Store citizen data in IPFS and register DID on Indy ledger
 */
async function storeCitizenData(citizenData) {
    try {
        // Store citizen data in IPFS
        const ipfsHash = await storeInIPFS(citizenData);
        
        // Create DID on Indy ledger
        const [did, verkey] = await indy.createAndStoreMyDid(walletHandle, {});
        
        // Create DID document
        const didDocument = {
            "@context": [
                "https://www.w3.org/ns/did/v1",
                "https://w3id.org/security/suites/ed25519-2020/v1"
            ],
            "id": did,
            "verificationMethod": [{
                "id": `${did}#key-1`,
                "type": "Ed25519VerificationKey2020",
                "controller": did,
                "publicKeyBase58": verkey
            }],
            "authentication": [`${did}#key-1`],
            "service": [{
                "id": `${did}#ipfs-storage`,
                "type": "IPFSStorage",
                "serviceEndpoint": `ipfs://${ipfsHash}`
            }]
        };
        
        // Store DID document in IPFS
        const didDocumentHash = await storeInIPFS(didDocument);
        
        // Submit NYM transaction to Indy ledger
        const nymRequest = await indy.buildNymRequest(
            did, // submitter DID
            did, // target DID
            verkey, // verkey
            null, // alias
            'ENDORSER' // role
        );
        
        // Sign and submit the transaction
        const signedNymRequest = await indy.signRequest(walletHandle, did, nymRequest);
        await indy.submitRequest(indyPool, signedNymRequest);
        
        return {
            did,
            verkey,
            ipfsHash,
            didDocumentHash,
            didDocument
        };
    } catch (error) {
        console.error('Error storing citizen data:', error);
        throw error;
    }
}

/**
 * Store service request in IPFS
 */
async function storeServiceRequest(requestData) {
    try {
        const timestamp = new Date().toISOString();
        const serviceRequest = {
            ...requestData,
            timestamp,
            status: 'pending'
        };
        
        const ipfsHash = await storeInIPFS(serviceRequest);
        
        // Create a schema transaction on Indy ledger for service request tracking
        const schemaRequest = await indy.buildSchemaRequest(
            requestData.citizen_did,
            {
                name: `ServiceRequest_${requestData.service_id}`,
                version: '1.0',
                attributes: ['request_id', 'citizen_did', 'service_id', 'status', 'ipfs_hash', 'timestamp']
            }
        );
        
        const signedSchemaRequest = await indy.signRequest(walletHandle, requestData.citizen_did, schemaRequest);
        await indy.submitRequest(indyPool, signedSchemaRequest);
        
        return {
            ipfsHash,
            timestamp,
            serviceRequest
        };
    } catch (error) {
        console.error('Error storing service request:', error);
        throw error;
    }
}

/**
 * Store government service in IPFS and create service DID
 */
async function storeGovernmentService(serviceData) {
    try {
        // Create DID for the service
        const [serviceDid, serviceVerkey] = await indy.createAndStoreMyDid(walletHandle, {});
        
        // Create service data with DID
        const serviceWithDid = {
            ...serviceData,
            service_did: serviceDid,
            service_verkey: serviceVerkey,
            created_at: new Date().toISOString(),
            is_active: true
        };
        
        // Store in IPFS
        const ipfsHash = await storeInIPFS(serviceWithDid);
        
        // Create DID document for service
        const didDocument = {
            "@context": [
                "https://www.w3.org/ns/did/v1",
                "https://w3id.org/security/suites/ed25519-2020/v1",
                "https://gov.in/services/v1"
            ],
            "id": serviceDid,
            "verificationMethod": [{
                "id": `${serviceDid}#key-1`,
                "type": "Ed25519VerificationKey2020",
                "controller": serviceDid,
                "publicKeyBase58": serviceVerkey
            }],
            "authentication": [`${serviceDid}#key-1`],
            "service": [{
                "id": `${serviceDid}#service-endpoint`,
                "type": "GovernmentService",
                "serviceEndpoint": `ipfs://${ipfsHash}`,
                "serviceName": serviceData.service_name,
                "department": serviceData.department
            }]
        };
        
        // Store DID document in IPFS
        const didDocumentHash = await storeInIPFS(didDocument);
        
        // Register service DID on Indy ledger
        const nymRequest = await indy.buildNymRequest(
            serviceDid,
            serviceDid,
            serviceVerkey,
            null,
            'ENDORSER'
        );
        
        const signedNymRequest = await indy.signRequest(walletHandle, serviceDid, nymRequest);
        await indy.submitRequest(indyPool, signedNymRequest);
        
        return {
            ...serviceWithDid,
            ipfsHash,
            didDocument,
            didDocumentHash
        };
    } catch (error) {
        console.error('Error storing government service:', error);
        throw error;
    }
}

/**
 * Store KYC request in IPFS and create credential definition
 */
async function storeKYCRequest(kycData) {
    try {
        const timestamp = new Date().toISOString();
        const kycRequest = {
            ...kycData,
            timestamp,
            status: 'pending'
        };
        
        const ipfsHash = await storeInIPFS(kycRequest);
        
        // Create credential definition for KYC on Indy ledger
        const credDefRequest = await indy.buildCredDefRequest(
            kycData.did,
            {
                schemaId: 'KYCCredential:1.0',
                tag: 'KYC',
                type: 'CL',
                config: { support_revocation: false }
            }
        );
        
        const signedCredDefRequest = await indy.signRequest(walletHandle, kycData.did, credDefRequest);
        await indy.submitRequest(indyPool, signedCredDefRequest);
        
        return {
            ipfsHash,
            timestamp,
            kycRequest
        };
    } catch (error) {
        console.error('Error storing KYC request:', error);
        throw error;
    }
}

/**
 * Create and store verifiable credential in IPFS
 */
async function createVerifiableCredential(serviceData, citizenDid, issuerDid) {
    try {
        const credentialId = require('uuid').v4();
        const timestamp = new Date().toISOString();
        
        const credential = {
            "@context": [
                "https://www.w3.org/2018/credentials/v1",
                "https://gov.in/credentials/v1"
            ],
            "id": `https://gov.in/credentials/${credentialId}`,
            "type": ["VerifiableCredential", "GovernmentServiceCredential"],
            "issuer": {
                "id": issuerDid,
                "name": "Government of India"
            },
            "issuanceDate": timestamp,
            "credentialSubject": {
                "id": citizenDid,
                "serviceId": serviceData.service_id,
                "serviceName": serviceData.service_name,
                "approvalData": serviceData,
                "approvedAt": timestamp
            }
        };
        
        // Store credential in IPFS
        const credentialHash = await storeInIPFS(credential);
        
        // Issue credential on Indy ledger
        const credentialOffer = await indy.issuerCreateCredentialOffer(
            walletHandle,
            'KYCCredential:1.0' // credential definition ID
        );
        
        const credentialRequest = await indy.proverCreateCredentialReq(
            walletHandle,
            citizenDid,
            credentialOffer,
            'KYCCredential:1.0', // credential definition
            'master_secret' // master secret ID
        );
        
        return {
            credential,
            credentialHash,
            credentialOffer,
            credentialRequest
        };
    } catch (error) {
        console.error('Error creating verifiable credential:', error);
        throw error;
    }
}

/**
 * Get DID from Indy ledger
 */
async function getDIDFromLedger(did) {
    try {
        const getNymRequest = await indy.buildGetNymRequest(null, did);
        const getNymResponse = await indy.submitRequest(indyPool, getNymRequest);
        return JSON.parse(getNymResponse.result.data);
    } catch (error) {
        console.error('Error getting DID from ledger:', error);
        throw error;
    }
}

/**
 * Update citizen KYC status
 */
async function updateCitizenKYCStatus(did, status, approvedBy = null) {
    try {
        // Get current citizen data from IPFS via DID document
        const didData = await getDIDFromLedger(did);
        const ipfsHash = didData.serviceEndpoint?.replace('ipfs://', '');
        
        if (ipfsHash) {
            const citizenData = await retrieveFromIPFS(ipfsHash);
            citizenData.kyc_status = status;
            citizenData.updated_at = new Date().toISOString();
            if (approvedBy) citizenData.approved_by = approvedBy;
            
            // Store updated data in IPFS
            const newIpfsHash = await storeInIPFS(citizenData);
            
            // Update DID document service endpoint
            const attribRequest = await indy.buildAttribRequest(
                did,
                did,
                null,
                { serviceEndpoint: `ipfs://${newIpfsHash}` },
                null
            );
            
            const signedAttribRequest = await indy.signRequest(walletHandle, did, attribRequest);
            await indy.submitRequest(indyPool, signedAttribRequest);
            
            return { success: true, newIpfsHash };
        }
        
        throw new Error('No IPFS hash found for citizen');
    } catch (error) {
        console.error('Error updating KYC status:', error);
        throw error;
    }
}

/**
 * Initialize default government services
 */
async function initializeDefaultServices() {
    const defaultServices = [
        {
            service_id: "passport",
            service_name: "Passport Application",
            description: "Apply for Indian passport",
            requirements: { documents: ["birth_certificate", "address_proof"] },
            department: "Ministry of External Affairs",
            processing_time: "30-45 days",
            fees: "₹1,500"
        },
        {
            service_id: "driving_license",
            service_name: "Driving License",
            description: "Apply for driving license",
            requirements: { documents: ["age_proof", "address_proof", "medical_certificate"] },
            department: "Transport Department",
            processing_time: "15-20 days",
            fees: "₹500"
        },
        {
            service_id: "pan_card",
            service_name: "PAN Card Application",
            description: "Apply for Permanent Account Number",
            requirements: { documents: ["identity_proof", "address_proof"] },
            department: "Income Tax Department",
            processing_time: "10-15 days",
            fees: "₹110"
        },
        {
            service_id: "voter_id",
            service_name: "Voter ID Card",
            description: "Apply for Voter ID card",
            requirements: { documents: ["age_proof", "address_proof"] },
            department: "Election Commission",
            processing_time: "30 days",
            fees: "Free"
        }
    ];
    
    const services = [];
    for (const serviceData of defaultServices) {
        try {
            const service = await storeGovernmentService(serviceData);
            services.push(service);
        } catch (error) {
            console.error(`Error creating service ${serviceData.service_id}:`, error);
        }
    }
    
    return services;
}

/**
 * Get storage connections
 */
function getStorageConnections() {
    return { ipfsClient, indyPool, walletHandle };
}

/**
 * Close storage connections
 */
async function closeStorageConnections() {
    try {
        if (walletHandle) {
            await indy.closeWallet(walletHandle);
        }
        if (indyPool) {
            await indy.closePoolLedger(indyPool);
        }
    } catch (error) {
        console.error('Error closing storage connections:', error);
    }
}

/**
 * Simulate Aadhaar verification
 */
function simulateAadhaarVerification(aadhaarNumber) {
    // Simple validation: 12 digits
    if (aadhaarNumber && aadhaarNumber.length === 12 && /^\d{12}$/.test(aadhaarNumber)) {
        // Simulate 90% success rate
        const hash = aadhaarNumber.split('').reduce((acc, digit) => acc + parseInt(digit), 0);
        return hash % 10 !== 0;
    }
    return false;
}

module.exports = {
    initializeStorage,
    storeInIPFS,
    retrieveFromIPFS,
    storeCitizenData,
    storeServiceRequest,
    storeGovernmentService,
    storeKYCRequest,
    createVerifiableCredential,
    getDIDFromLedger,
    updateCitizenKYCStatus,
    initializeDefaultServices,
    getStorageConnections,
    closeStorageConnections,
    simulateAadhaarVerification
};
