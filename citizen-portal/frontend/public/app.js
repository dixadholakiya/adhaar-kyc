/**
 * Citizen Portal Operations - Node.js Frontend
 * Handles all UI interactions and API communications
 */

let currentDID = null;
let citizenData = null;

// Initialize the citizen portal
function initializeCitizenPortal() {
    console.log('🚀 Initializing Citizen Portal with Node.js Frontend');
    
    // Set up event listeners
    const registrationForm = document.getElementById('registrationForm');
    const loginForm = document.getElementById('loginForm');
    
    if (registrationForm) {
        registrationForm.addEventListener('submit', handleRegistration);
    }
    
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }
    
    // Check if user was previously logged in
    const savedDID = localStorage.getItem('citizenDID');
    if (savedDID) {
        currentDID = savedDID;
        loadCitizenData();
    }
}

// Show/hide sections
function showSection(sectionId) {
    console.log(`📋 Switching to section: ${sectionId}`);
    
    const sections = ['main-menu', 'registration', 'login', 'dashboard', 'services', 'requests'];
    sections.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.classList.add('hidden');
        }
    });
    
    const targetSection = document.getElementById(sectionId);
    if (targetSection) {
        targetSection.classList.remove('hidden');
    }
    
    // Load data when switching to certain sections
    if (sectionId === 'services') {
        loadServices();
    } else if (sectionId === 'requests') {
        loadRequests();
    }
}

// Display status messages with enhanced styling
function showStatus(message, type = 'info') {
    console.log(`📢 Status (${type}): ${message}`);
    
    const statusEl = document.getElementById('status');
    if (statusEl) {
        statusEl.textContent = message;
        statusEl.className = `status ${type}`;
        statusEl.classList.remove('hidden');
        
        // Auto-hide after 5 seconds
        setTimeout(() => {
            statusEl.classList.add('hidden');
        }, 5000);
    }
}

// Enhanced API call with better error handling
async function apiCall(endpoint, options = {}) {
    try {
        const response = await fetch(endpoint, {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            },
            ...options
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error?.message || data.detail || `HTTP ${response.status}`);
        }
        
        return data;
    } catch (error) {
        console.error('API Call Error:', error);
        throw error;
    }
}

// Handle citizen registration with enhanced feedback
async function handleRegistration(event) {
    event.preventDefault();
    console.log('📝 Starting citizen registration...');
    
    const submitButton = event.target.querySelector('button[type="submit"]');
    const originalText = submitButton.innerHTML;
    
    // Show loading state
    submitButton.innerHTML = '<span class="loading"></span>Generating Ring-LWE DID...';
    submitButton.disabled = true;
    
    const formData = {
        aadhaar_number: document.getElementById('aadhaar').value.trim(),
        citizen_name: document.getElementById('name').value.trim(),
        phone_number: document.getElementById('phone').value.trim(),
        email: document.getElementById('email').value.trim(),
        address: document.getElementById('address').value.trim()
    };
    
    // Validate Aadhaar number
    if (!/^[0-9]{12}$/.test(formData.aadhaar_number)) {
        showStatus('❌ Please enter a valid 12-digit Aadhaar number', 'error');
        submitButton.innerHTML = originalText;
        submitButton.disabled = false;
        return;
    }
    
    try {
        showStatus('🔐 Generating quantum-resistant Ring-LWE DID...', 'pending');
        
        const result = await apiCall('/register', {
            method: 'POST',
            body: JSON.stringify(formData)
        });
        
        if (result.success) {
            showStatus('✅ Registration successful! Your DID has been created and KYC submitted.', 'success');
            currentDID = result.did;
            citizenData = result;
            
            // Save DID for future sessions
            localStorage.setItem('citizenDID', currentDID);
            
            // Show registration success details
            const statusEl = document.getElementById('status');
            statusEl.innerHTML = `
                <div>
                    <strong>✅ Registration Successful!</strong><br>
                    <strong>Your DID:</strong> <code>${result.did}</code><br>
                    <strong>Ring-LWE Parameters:</strong> n=256, q=12289<br>
                    <strong>Security Level:</strong> Quantum-resistant 256-bit<br>
                    <small>KYC verification pending with government</small>
                </div>
            `;
            
            // Show dashboard after 3 seconds
            setTimeout(() => {
                updateDashboard(result);
                showSection('dashboard');
            }, 3000);
        } else {
            throw new Error(result.message || 'Registration failed');
        }
        
    } catch (error) {
        console.error('Registration error:', error);
        showStatus(`❌ Registration failed: ${error.message}`, 'error');
    } finally {
        // Restore button state
        submitButton.innerHTML = originalText;
        submitButton.disabled = false;
    }
}

// Handle citizen login
async function handleLogin(event) {
    event.preventDefault();
    console.log('🔓 Attempting citizen login...');
    
    const did = document.getElementById('loginDid').value.trim();
    
    if (!did.startsWith('did:sds:')) {
        showStatus('❌ Please enter a valid DID starting with "did:sds:"', 'error');
        return;
    }
    
    currentDID = did;
    
    try {
        await loadCitizenData();
    } catch (error) {
        showStatus(`❌ Login failed: ${error.message}`, 'error');
    }
}

// Load citizen data from API
async function loadCitizenData() {
    if (!currentDID) return;
    
    try {
        showStatus('🔍 Loading citizen data...', 'pending');
        
        const result = await apiCall(`/citizen/${encodeURIComponent(currentDID)}`);
        
        citizenData = result;
        localStorage.setItem('citizenDID', currentDID);
        updateDashboard(result);
        showSection('dashboard');
        showStatus('✅ Welcome back to your digital identity!', 'success');
        
    } catch (error) {
        console.error('Load citizen data error:', error);
        showStatus(`❌ Failed to load citizen data: ${error.message}`, 'error');
        currentDID = null;
        localStorage.removeItem('citizenDID');
    }
}

// Update dashboard with citizen information
function updateDashboard(data) {
    console.log('📊 Updating dashboard with citizen data');
    
    // Update citizen info
    const citizenInfo = document.getElementById('citizenInfo');
    if (citizenInfo) {
        citizenInfo.innerHTML = `
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px;">
                <div>
                    <h3>👤 ${data.citizen_name || 'Citizen'}</h3>
                    <p><strong>📅 Registration:</strong> ${new Date(data.created_at).toLocaleDateString()}</p>
                </div>
                <div style="text-align: right;">
                    <div style="display: inline-block; padding: 10px; background: linear-gradient(135deg, #667eea, #764ba2); color: white; border-radius: 8px;">
                        <strong>🔐 Ring-LWE Secured</strong><br>
                        <small>256-bit Quantum-Resistant</small>
                    </div>
                </div>
            </div>
        `;
    }
    
    // Update KYC status
    const kycStatus = document.getElementById('kycStatus');
    if (kycStatus) {
        const status = data.kyc_status || 'pending';
        let statusClass = 'pending';
        let statusMessage = '';
        let statusIcon = '';
        
        switch (status) {
            case 'approved':
                statusClass = 'success';
                statusIcon = '✅';
                statusMessage = 'KYC Verified - You can now request government services';
                break;
            case 'rejected':
                statusClass = 'error';
                statusIcon = '❌';
                statusMessage = 'KYC Rejected - Please contact support';
                break;
            default:
                statusIcon = '⏳';
                statusMessage = 'KYC Pending - Awaiting government verification via Aadhaar e-KYC';
        }
        
        kycStatus.className = `status ${statusClass}`;
        kycStatus.innerHTML = `${statusIcon} <strong>KYC Status:</strong> ${statusMessage}`;
    }
    
    // Update DID display
    const didDisplay = document.getElementById('didDisplay');
    if (didDisplay) {
        const didDoc = data.did_document;
        didDisplay.innerHTML = `
            <div>
                <strong>🆔 Your Digital Identity (DID):</strong><br>
                <code style="font-size: 1.1em; color: #667eea;">${currentDID}</code><br><br>
                
                <strong>🔐 Cryptographic Details:</strong><br>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin: 10px 0;">
                    <div>• <strong>Algorithm:</strong> Ring-LWE</div>
                    <div>• <strong>Security:</strong> 256-bit</div>
                    <div>• <strong>Ring Size (n):</strong> 256</div>
                    <div>• <strong>Modulus (q):</strong> 12,289</div>
                </div>
                
                ${didDoc?.authentication?.[0]?.signature ? `
                    <strong>✍️ Digital Signature:</strong><br>
                    <code style="font-size: 0.9em;">${didDoc.authentication[0].signature}</code><br>
                    <small>Generated: ${new Date(didDoc.authentication[0].timestamp).toLocaleString()}</small><br><br>
                ` : ''}
                
                <small style="color: #666;">
                    🛡️ This is your unique, quantum-resistant digital identity secured with advanced Ring-LWE cryptography
                    featuring Number Theoretic Transform (NTT) and tanh-enhanced randomness.
                </small>
            </div>
        `;
    }
    
    // Enable/disable services button
    const servicesBtn = document.getElementById('servicesBtn');
    if (servicesBtn) {
        const isKycApproved = (data.kyc_status === 'approved');
        servicesBtn.disabled = !isKycApproved;
        
        if (!isKycApproved) {
            servicesBtn.innerHTML = '🏛️ Services (KYC Required)';
            servicesBtn.style.opacity = '0.6';
        } else {
            servicesBtn.innerHTML = '🏛️ Browse Services';
            servicesBtn.style.opacity = '1';
        }
    }
}

// Load available services
async function loadServices() {
    try {
        showStatus('📋 Loading government services...', 'pending');
        
        const result = await apiCall('/services');
        
        if (result && result.services) {
            displayServices(result.services);
            showStatus('', ''); // Clear status
        } else {
            showStatus('⚠️ Unable to load services.', 'error');
        }
        
    } catch (error) {
        console.error('Load services error:', error);
        showStatus(`❌ Failed to load services: ${error.message}`, 'error');
    }
}

// Display services in the UI with enhanced styling
function displayServices(services) {
    console.log(`🏛️ Displaying ${services.length} government services`);
    
    const servicesList = document.getElementById('servicesList');
    if (!servicesList) return;
    
    servicesList.innerHTML = '';
    
    services.forEach(service => {
        const serviceCard = document.createElement('div');
        serviceCard.className = 'card service-card';
        
        const isKycApproved = (citizenData && citizenData.kyc_status === 'approved');
        
        serviceCard.innerHTML = `
            <div style="position: relative;">
                <h3>${service.service_name}</h3>
                <p><strong>🏛️ Department:</strong> ${service.department}</p>
                <p><strong>📝 Description:</strong> ${service.description}</p>
                <p><strong>⏱️ Processing Time:</strong> ${service.processing_time}</p>
                <p><strong>💰 Fees:</strong> ${service.fees}</p>
                
                ${service.service_did ? `
                    <p><strong>🆔 Service DID:</strong> <code style="font-size: 0.9em;">${service.service_did}</code></p>
                ` : ''}
                
                <div style="margin-top: 20px; text-align: center;">
                    ${isKycApproved 
                        ? `<button class="btn" onclick="requestService('${service.service_id}', '${service.service_name}')">
                             📤 Request Service
                           </button>`
                        : `<button class="btn" disabled style="opacity: 0.5;">
                             🔒 KYC Required
                           </button>`
                    }
                </div>
                
                ${!isKycApproved ? `
                    <div style="margin-top: 10px; text-align: center;">
                        <small style="color: #856404; font-weight: 500;">
                            Complete your KYC verification to access this service
                        </small>
                    </div>
                ` : ''}
            </div>
        `;
        servicesList.appendChild(serviceCard);
    });
}

// Request a service
async function requestService(serviceId, serviceName) {
    if (!currentDID || !citizenData || citizenData.kyc_status !== 'approved') {
        showStatus('❌ KYC verification required to request services.', 'error');
        return;
    }
    
    const requestData = {
        service_id: serviceId,
        service_name: serviceName,
        request_data: {
            service_id: serviceId,
            requested_by: citizenData.citizen_name,
            request_time: new Date().toISOString(),
            citizen_did: currentDID
        }
    };
    
    try {
        showStatus('📤 Submitting service request...', 'pending');
        
        const result = await apiCall(`/request-service?citizen_did=${encodeURIComponent(currentDID)}`, {
            method: 'POST',
            body: JSON.stringify(requestData)
        });
        
        if (result.success) {
            showStatus(`✅ Service request for "${serviceName}" submitted successfully!`, 'success');
            
            // Redirect to requests view after 2 seconds
            setTimeout(() => {
                showSection('requests');
            }, 2000);
        } else {
            throw new Error(result.message || 'Request failed');
        }
        
    } catch (error) {
        console.error('Request service error:', error);
        showStatus(`❌ Failed to submit request: ${error.message}`, 'error');
    }
}

// Load user's service requests
async function loadRequests() {
    if (!currentDID) return;
    
    try {
        showStatus('📋 Loading your requests...', 'pending');
        
        const result = await apiCall(`/citizen/${encodeURIComponent(currentDID)}/requests`);
        
        if (result && result.requests) {
            displayRequests(result.requests);
            showStatus('', ''); // Clear status
        } else {
            showStatus('⚠️ Unable to load requests.', 'error');
        }
        
    } catch (error) {
        console.error('Load requests error:', error);
        showStatus(`❌ Failed to load requests: ${error.message}`, 'error');
    }
}

// Display requests in the UI
function displayRequests(requests) {
    console.log(`📋 Displaying ${requests.length} service requests`);
    
    const requestsList = document.getElementById('requestsList');
    if (!requestsList) return;
    
    if (!requests || requests.length === 0) {
        requestsList.innerHTML = `
            <div class="card" style="text-align: center; padding: 40px;">
                <h3>📋 No Service Requests Yet</h3>
                <p>You haven't made any service requests yet. Visit the services section to request government services.</p>
                <button class="btn" onclick="showSection('services')">🏛️ Browse Services</button>
            </div>
        `;
        return;
    }
    
    requestsList.innerHTML = '';
    
    requests.forEach(request => {
        const requestCard = document.createElement('div');
        requestCard.className = 'card';
        
        let statusClass = 'pending';
        let statusIcon = '⏳';
        
        switch (request.status) {
            case 'approved':
                statusClass = 'success';
                statusIcon = '✅';
                break;
            case 'rejected':
                statusClass = 'error';
                statusIcon = '❌';
                break;
        }
        
        requestCard.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                <h3>${request.service_name}</h3>
                <div class="status ${statusClass}" style="margin: 0; padding: 8px 15px;">
                    ${statusIcon} ${request.status.toUpperCase()}
                </div>
            </div>
            <p><strong>📋 Request ID:</strong> <code>${request.request_id}</code></p>
            <p><strong>📅 Submitted:</strong> ${new Date(request.created_at).toLocaleString()}</p>
            
            ${request.verifiable_credential ? `
                <div style="margin-top: 20px; padding: 20px; background: linear-gradient(135deg, #d4edda 0%, #c3e6cb 100%); border-radius: 8px;">
                    <h4>🏆 Verifiable Credential Received</h4>
                    <p><strong>Credential ID:</strong> <code>${request.verifiable_credential.id}</code></p>
                    <p><strong>Issued By:</strong> ${request.verifiable_credential.issuer.name}</p>
                    <p><strong>Issue Date:</strong> ${request.verifiable_credential.issuanceDate}</p>
                    <button class="btn btn-secondary" onclick="showCredentialDetails('${request.request_id}')">
                        📜 View Full Credential
                    </button>
                </div>
            ` : ''}
        `;
        
        requestsList.appendChild(requestCard);
    });
}

// Show credential details (placeholder for future implementation)
function showCredentialDetails(requestId) {
    showStatus('📜 Credential viewer coming soon! Request ID: ' + requestId, 'pending');
}

// Logout function
function logout() {
    localStorage.removeItem('citizenDID');
    currentDID = null;
    citizenData = null;
    showSection('main-menu');
    showStatus('👋 Logged out successfully.', 'success');
}

// Make functions globally available
window.showSection = showSection;
window.requestService = requestService;
window.showCredentialDetails = showCredentialDetails;
window.logout = logout;

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeCitizenPortal();
});

console.log('✅ Citizen Portal JavaScript Loaded - Node.js Frontend Ready!');
