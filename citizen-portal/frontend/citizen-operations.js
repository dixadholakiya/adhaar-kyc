/**
 * Citizen Portal Operations
 * Handles all UI interactions and API communications
 */

const API_BASE = 'http://localhost:8081';
let currentDID = null;
let citizenData = null;

// Initialize the citizen portal
function initializeCitizenPortal() {
    console.log('🚀 Initializing Citizen Portal');
    
    // Set up event listeners
    document.getElementById('registrationForm').addEventListener('submit', handleRegistration);
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    
    // Check if user was previously logged in
    const savedDID = localStorage.getItem('citizenDID');
    if (savedDID) {
        currentDID = savedDID;
        loadCitizenData();
    }
}

// Show/hide sections
function showSection(sectionId) {
    const sections = ['main-menu', 'registration', 'login', 'dashboard', 'services', 'requests'];
    sections.forEach(id => {
        document.getElementById(id).classList.add('hidden');
    });
    document.getElementById(sectionId).classList.remove('hidden');
    
    // Load data when switching to certain sections
    if (sectionId === 'services') {
        loadServices();
    } else if (sectionId === 'requests') {
        loadRequests();
    }
}

// Display status messages
function showStatus(message, type = 'info') {
    const statusEl = document.getElementById('status');
    statusEl.textContent = message;
    statusEl.className = `status ${type}`;
    statusEl.classList.remove('hidden');
    
    // Hide after 5 seconds
    setTimeout(() => {
        statusEl.classList.add('hidden');
    }, 5000);
}

// Handle citizen registration
async function handleRegistration(event) {
    event.preventDefault();
    
    const formData = {
        aadhaar_number: document.getElementById('aadhaar').value,
        citizen_name: document.getElementById('name').value,
        phone_number: document.getElementById('phone').value,
        email: document.getElementById('email').value,
        address: document.getElementById('address').value
    };
    
    try {
        showStatus('🔐 Generating Ring-LWE DID...', 'pending');
        
        const response = await fetch(`${API_BASE}/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(formData)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            showStatus('✅ Registration successful! DID created and KYC submitted.', 'success');
            currentDID = result.did;
            citizenData = result;
            
            // Save DID for future sessions
            localStorage.setItem('citizenDID', currentDID);
            
            // Show dashboard
            updateDashboard(result);
            showSection('dashboard');
            
        } else {
            showStatus(`❌ Registration failed: ${result.detail}`, 'error');
        }
        
    } catch (error) {
        console.error('Registration error:', error);
        showStatus('❌ Registration failed. Please try again.', 'error');
    }
}

// Handle citizen login
async function handleLogin(event) {
    event.preventDefault();
    
    const did = document.getElementById('loginDid').value;
    currentDID = did;
    
    try {
        await loadCitizenData();
        
    } catch (error) {
        showStatus('❌ Login failed. Please check your DID.', 'error');
    }
}

// Load citizen data from API
async function loadCitizenData() {
    if (!currentDID) return;
    
    try {
        showStatus('🔍 Loading citizen data...', 'pending');
        
        const response = await fetch(`${API_BASE}/citizen/${currentDID}`);
        const result = await response.json();
        
        if (response.ok) {
            citizenData = result;
            localStorage.setItem('citizenDID', currentDID);
            updateDashboard(result);
            showSection('dashboard');
            showStatus('✅ Welcome back!', 'success');
            
        } else {
            showStatus(`❌ ${result.detail}`, 'error');
        }
        
    } catch (error) {
        console.error('Load citizen data error:', error);
        showStatus('❌ Failed to load citizen data.', 'error');
    }
}

// Update dashboard with citizen information
function updateDashboard(data) {
    // Update citizen info
    const citizenInfo = document.getElementById('citizenInfo');
    citizenInfo.innerHTML = `
        <h3>Welcome, ${data.citizen_name || 'Citizen'}</h3>
        <p><strong>Registration:</strong> ${new Date(data.created_at).toLocaleDateString()}</p>
    `;
    
    // Update KYC status
    const kycStatus = document.getElementById('kycStatus');
    const status = data.kyc_status || 'pending';
    let statusClass = 'pending';
    let statusMessage = '';
    
    switch (status) {
        case 'approved':
            statusClass = 'success';
            statusMessage = '✅ KYC Verified - You can now request government services';
            break;
        case 'rejected':
            statusClass = 'error';
            statusMessage = '❌ KYC Rejected - Please contact support';
            break;
        default:
            statusMessage = '⏳ KYC Pending - Awaiting government verification';
    }
    
    kycStatus.className = `status ${statusClass}`;
    kycStatus.textContent = statusMessage;
    
    // Update DID display
    const didDisplay = document.getElementById('didDisplay');
    didDisplay.innerHTML = `
        <strong>Your Digital Identity (DID):</strong><br>
        ${currentDID}<br><br>
        <small>This is your unique, quantum-resistant digital identity generated using Ring-LWE cryptography.</small>
    `;
    
    // Enable/disable services button
    const servicesBtn = document.getElementById('servicesBtn');
    servicesBtn.disabled = status !== 'approved';
    if (status !== 'approved') {
        servicesBtn.textContent = 'Services (KYC Required)';
        servicesBtn.style.opacity = '0.5';
    }
}

// Load available services
async function loadServices() {
    try {
        showStatus('📋 Loading government services...', 'pending');
        
        const response = await fetch(`${API_BASE}/services`);
        const result = await response.json();
        
        if (response.ok && result.services) {
            displayServices(result.services);
            showStatus('', ''); // Clear status
            
        } else {
            showStatus('⚠️ Unable to load services.', 'error');
        }
        
    } catch (error) {
        console.error('Load services error:', error);
        showStatus('❌ Failed to load services.', 'error');
    }
}

// Display services in the UI
function displayServices(services) {
    const servicesList = document.getElementById('servicesList');
    servicesList.innerHTML = '';
    
    services.forEach(service => {
        const serviceCard = document.createElement('div');
        serviceCard.className = 'card service-card';
        serviceCard.innerHTML = `
            <h3>${service.service_name}</h3>
            <p><strong>Department:</strong> ${service.department}</p>
            <p><strong>Description:</strong> ${service.description}</p>
            <p><strong>Processing Time:</strong> ${service.processing_time}</p>
            <p><strong>Fees:</strong> ${service.fees}</p>
            <p><strong>Service DID:</strong> <code>${service.service_did || 'N/A'}</code></p>
            <div style="margin-top: 15px;">
                ${citizenData && citizenData.kyc_status === 'approved' 
                    ? `<button class="btn" onclick="requestService('${service.service_id}', '${service.service_name}')">Request Service</button>`
                    : `<button class="btn" disabled style="opacity: 0.5;">KYC Required</button>`
                }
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
            request_time: new Date().toISOString()
        }
    };
    
    try {
        showStatus('📤 Submitting service request...', 'pending');
        
        const response = await fetch(`${API_BASE}/request-service?citizen_did=${currentDID}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestData)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            showStatus('✅ Service request submitted successfully!', 'success');
            // Redirect to requests view
            setTimeout(() => {
                showSection('requests');
            }, 2000);
            
        } else {
            showStatus(`❌ Request failed: ${result.detail}`, 'error');
        }
        
    } catch (error) {
        console.error('Request service error:', error);
        showStatus('❌ Failed to submit request.', 'error');
    }
}

// Load user's service requests
async function loadRequests() {
    if (!currentDID) return;
    
    try {
        showStatus('📋 Loading your requests...', 'pending');
        
        const response = await fetch(`${API_BASE}/citizen/${currentDID}/requests`);
        const result = await response.json();
        
        if (response.ok) {
            displayRequests(result.requests);
            showStatus('', ''); // Clear status
            
        } else {
            showStatus('⚠️ Unable to load requests.', 'error');
        }
        
    } catch (error) {
        console.error('Load requests error:', error);
        showStatus('❌ Failed to load requests.', 'error');
    }
}

// Display requests in the UI
function displayRequests(requests) {
    const requestsList = document.getElementById('requestsList');
    
    if (!requests || requests.length === 0) {
        requestsList.innerHTML = '<p>No service requests found.</p>';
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
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <h3>${request.service_name}</h3>
                <div class="status ${statusClass}" style="margin: 0;">
                    ${statusIcon} ${request.status.toUpperCase()}
                </div>
            </div>
            <p><strong>Request ID:</strong> ${request.request_id}</p>
            <p><strong>Submitted:</strong> ${new Date(request.created_at).toLocaleString()}</p>
            
            ${request.verifiable_credential ? `
                <div style="margin-top: 15px;">
                    <h4>🏆 Verifiable Credential Received</h4>
                    <div class="did-display">
                        <strong>Credential ID:</strong> ${request.verifiable_credential.id}<br>
                        <strong>Issued By:</strong> ${request.verifiable_credential.issuer.name}<br>
                        <strong>Issue Date:</strong> ${request.verifiable_credential.issuanceDate}
                    </div>
                    <button class="btn btn-secondary" onclick="showCredentialDetails('${request.request_id}')">
                        View Full Credential
                    </button>
                </div>
            ` : ''}
        `;
        
        requestsList.appendChild(requestCard);
    });
}

// Show credential details
function showCredentialDetails(requestId) {
    // Find the request and show credential in a modal or new section
    showStatus('📜 Credential details functionality coming soon!', 'pending');
}

// Logout function
function logout() {
    localStorage.removeItem('citizenDID');
    currentDID = null;
    citizenData = null;
    showSection('main-menu');
    showStatus('👋 Logged out successfully.', 'success');
}

// Utility function to format DID for display
function formatDID(did) {
    if (!did) return 'Not available';
    if (did.length > 50) {
        return did.substring(0, 20) + '...' + did.substring(did.length - 20);
    }
    return did;
}

// Export functions for global access
window.showSection = showSection;
window.requestService = requestService;
window.showCredentialDetails = showCredentialDetails;
window.logout = logout;
window.initializeCitizenPortal = initializeCitizenPortal;

console.log('✅ Citizen Portal Operations Loaded');
