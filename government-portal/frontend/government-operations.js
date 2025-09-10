/**
 * Government Portal Operations
 * Handles admin UI interactions and API communications
 */

const API_BASE = 'http://localhost:8082';
let currentKYCRequest = null;
let currentServiceRequest = null;

// Initialize the government portal
function initializeGovernmentPortal() {
    console.log('🏛️ Initializing Government Portal');
    
    // Load dashboard data
    loadDashboardStats();
    
    // Set up auto-refresh every 30 seconds
    setInterval(() => {
        refreshCurrentTab();
    }, 30000);
}

// Show/hide tabs
function showTab(tabId) {
    const tabs = ['dashboard', 'kyc-requests', 'service-requests', 'services'];
    const buttons = document.querySelectorAll('.nav button');
    
    // Hide all tabs
    tabs.forEach(id => {
        document.getElementById(id).classList.add('hidden');
    });
    
    // Update button states
    buttons.forEach(btn => {
        btn.className = 'inactive';
    });
    
    // Show selected tab
    document.getElementById(tabId).classList.remove('hidden');
    event.target.className = 'active';
    
    // Load tab-specific data
    switch(tabId) {
        case 'dashboard':
            loadDashboardStats();
            break;
        case 'kyc-requests':
            loadKYCRequests();
            break;
        case 'service-requests':
            loadServiceRequests();
            break;
        case 'services':
            loadServices();
            break;
    }
}

// Refresh current tab data
function refreshCurrentTab() {
    const activeTab = document.querySelector('.tab-content:not(.hidden)');
    if (activeTab) {
        const tabId = activeTab.id;
        switch(tabId) {
            case 'dashboard':
                loadDashboardStats();
                break;
            case 'kyc-requests':
                loadKYCRequests();
                break;
            case 'service-requests':
                loadServiceRequests();
                break;
        }
    }
}

// Load dashboard statistics
async function loadDashboardStats() {
    try {
        // Load KYC requests count
        const kycResponse = await fetch(`${API_BASE}/kyc/requests`);
        if (kycResponse.ok) {
            const kycData = await kycResponse.json();
            document.getElementById('kycPendingCount').textContent = kycData.requests.length;
        }
        
        // Load service requests count
        const serviceResponse = await fetch(`${API_BASE}/service-requests`);
        if (serviceResponse.ok) {
            const serviceData = await serviceResponse.json();
            document.getElementById('serviceRequestsCount').textContent = serviceData.requests.length;
        }
        
        // Load services count
        const servicesResponse = await fetch(`${API_BASE}/services`);
        if (servicesResponse.ok) {
            const servicesData = await servicesResponse.json();
            document.getElementById('totalServicesCount').textContent = servicesData.services.length;
        }
        
    } catch (error) {
        console.error('Error loading dashboard stats:', error);
    }
}

// Load KYC requests
async function loadKYCRequests() {
    try {
        const response = await fetch(`${API_BASE}/kyc/requests`);
        const data = await response.json();
        
        if (response.ok) {
            displayKYCRequests(data.requests);
        } else {
            console.error('Failed to load KYC requests:', data);
        }
        
    } catch (error) {
        console.error('Error loading KYC requests:', error);
    }
}

// Display KYC requests in table
function displayKYCRequests(requests) {
    const tableBody = document.getElementById('kycRequestsTable');
    tableBody.innerHTML = '';
    
    if (requests.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" style="text-align: center;">No pending KYC requests</td></tr>';
        return;
    }
    
    requests.forEach(request => {
        const row = document.createElement('tr');
        
        const truncatedDID = request.did.length > 30 
            ? request.did.substring(0, 15) + '...' + request.did.substring(request.did.length - 15)
            : request.did;
            
        row.innerHTML = `
            <td><code>${truncatedDID}</code></td>
            <td>${request.citizen_data.citizen_name}</td>
            <td>${request.citizen_data.aadhaar_number}</td>
            <td>
                <span class="status ${request.aadhaar_verified ? 'approved' : 'rejected'}">
                    ${request.aadhaar_verified ? '✅ Verified' : '❌ Failed'}
                </span>
            </td>
            <td>${new Date(request.created_at).toLocaleString()}</td>
            <td>
                <button class="btn" onclick="reviewKYC('${request.did}')">Review</button>
            </td>
        `;
        
        tableBody.appendChild(row);
    });
}

// Review KYC request
async function reviewKYC(did) {
    try {
        const response = await fetch(`${API_BASE}/kyc/requests`);
        const data = await response.json();
        
        if (response.ok) {
            const request = data.requests.find(r => r.did === did);
            if (request) {
                currentKYCRequest = request;
                showKYCModal(request);
            }
        }
        
    } catch (error) {
        console.error('Error loading KYC request:', error);
    }
}

// Show KYC approval modal
function showKYCModal(request) {
    const modal = document.getElementById('kycModal');
    const content = document.getElementById('kycModalContent');
    
    content.innerHTML = `
        <div style="margin-bottom: 20px;">
            <h4>Citizen Information</h4>
            <p><strong>DID:</strong> <code>${request.did}</code></p>
            <p><strong>Name:</strong> ${request.citizen_data.citizen_name}</p>
            <p><strong>Aadhaar:</strong> ${request.citizen_data.aadhaar_number}</p>
            <p><strong>Phone:</strong> ${request.citizen_data.phone_number}</p>
            <p><strong>Email:</strong> ${request.citizen_data.email}</p>
            <p><strong>Address:</strong> ${request.citizen_data.address}</p>
        </div>
        
        <div style="margin-bottom: 20px;">
            <h4>Verification Status</h4>
            <p><strong>Aadhaar Verification:</strong> 
                <span class="status ${request.aadhaar_verified ? 'approved' : 'rejected'}">
                    ${request.aadhaar_verified ? '✅ Passed' : '❌ Failed'}
                </span>
            </p>
            <p><strong>Submitted:</strong> ${new Date(request.created_at).toLocaleString()}</p>
        </div>
    `;
    
    modal.style.display = 'block';
}

// Process KYC approval/rejection
async function processKYC(status) {
    if (!currentKYCRequest) return;
    
    const officerId = 'GOV_' + Math.random().toString(36).substring(7).toUpperCase();
    
    try {
        const response = await fetch(`${API_BASE}/kyc/approve`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                did: currentKYCRequest.did,
                status: status,
                approved_by: officerId,
                rejection_reason: status === 'rejected' ? 'Failed verification requirements' : null
            })
        });
        
        const result = await response.json();
        
        if (response.ok) {
            alert(`✅ KYC ${status} successfully!`);
            closeModal('kycModal');
            loadKYCRequests(); // Refresh the list
            loadDashboardStats(); // Update dashboard
        } else {
            alert(`❌ Failed to ${status} KYC: ${result.detail}`);
        }
        
    } catch (error) {
        console.error(`Error processing KYC ${status}:`, error);
        alert(`❌ Error processing KYC ${status}`);
    }
}

// Load service requests
async function loadServiceRequests() {
    try {
        const response = await fetch(`${API_BASE}/service-requests`);
        const data = await response.json();
        
        if (response.ok) {
            displayServiceRequests(data.requests);
        } else {
            console.error('Failed to load service requests:', data);
        }
        
    } catch (error) {
        console.error('Error loading service requests:', error);
    }
}

// Display service requests in table
function displayServiceRequests(requests) {
    const tableBody = document.getElementById('serviceRequestsTable');
    tableBody.innerHTML = '';
    
    if (requests.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" style="text-align: center;">No pending service requests</td></tr>';
        return;
    }
    
    requests.forEach(request => {
        const row = document.createElement('tr');
        
        const truncatedDID = request.citizen_did.length > 30 
            ? request.citizen_did.substring(0, 15) + '...' + request.citizen_did.substring(request.citizen_did.length - 15)
            : request.citizen_did;
            
        const truncatedRequestId = request.request_id.length > 20 
            ? request.request_id.substring(0, 8) + '...' + request.request_id.substring(request.request_id.length - 8)
            : request.request_id;
            
        row.innerHTML = `
            <td><code>${truncatedRequestId}</code></td>
            <td><code>${truncatedDID}</code></td>
            <td>${request.service_data.service_name || request.service_id}</td>
            <td>${new Date(request.created_at).toLocaleString()}</td>
            <td><span class="status ${request.status}">${request.status.toUpperCase()}</span></td>
            <td>
                <button class="btn" onclick="reviewServiceRequest('${request.request_id}')">Review</button>
            </td>
        `;
        
        tableBody.appendChild(row);
    });
}

// Review service request
async function reviewServiceRequest(requestId) {
    try {
        const response = await fetch(`${API_BASE}/service-requests`);
        const data = await response.json();
        
        if (response.ok) {
            const request = data.requests.find(r => r.request_id === requestId);
            if (request) {
                currentServiceRequest = request;
                showServiceModal(request);
            }
        }
        
    } catch (error) {
        console.error('Error loading service request:', error);
    }
}

// Show service request approval modal
function showServiceModal(request) {
    const modal = document.getElementById('serviceModal');
    const content = document.getElementById('serviceModalContent');
    
    content.innerHTML = `
        <div style="margin-bottom: 20px;">
            <h4>Service Request Details</h4>
            <p><strong>Request ID:</strong> <code>${request.request_id}</code></p>
            <p><strong>Citizen DID:</strong> <code>${request.citizen_did}</code></p>
            <p><strong>Service:</strong> ${request.service_data.service_name || request.service_id}</p>
            <p><strong>Service ID:</strong> ${request.service_id}</p>
        </div>
        
        <div style="margin-bottom: 20px;">
            <h4>Request Data</h4>
            <pre style="background: #f8f9fa; padding: 15px; border-radius: 4px; overflow-x: auto;">
${JSON.stringify(request.service_data, null, 2)}
            </pre>
        </div>
        
        <div style="margin-bottom: 20px;">
            <h4>Request Information</h4>
            <p><strong>Status:</strong> 
                <span class="status ${request.status}">${request.status.toUpperCase()}</span>
            </p>
            <p><strong>Submitted:</strong> ${new Date(request.created_at).toLocaleString()}</p>
        </div>
    `;
    
    modal.style.display = 'block';
}

// Process service request approval/rejection
async function processServiceRequest(status) {
    if (!currentServiceRequest) return;
    
    const officerId = 'SRV_' + Math.random().toString(36).substring(7).toUpperCase();
    
    try {
        const response = await fetch(`${API_BASE}/service-requests/approve`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                request_id: currentServiceRequest.request_id,
                status: status,
                approved_by: officerId
            })
        });
        
        const result = await response.json();
        
        if (response.ok) {
            let message = `✅ Service request ${status} successfully!`;
            if (status === 'approved' && result.verifiable_credential) {
                message += ' Verifiable credential has been generated.';
            }
            alert(message);
            closeModal('serviceModal');
            loadServiceRequests(); // Refresh the list
            loadDashboardStats(); // Update dashboard
        } else {
            alert(`❌ Failed to ${status} service request: ${result.detail}`);
        }
        
    } catch (error) {
        console.error(`Error processing service request ${status}:`, error);
        alert(`❌ Error processing service request ${status}`);
    }
}

// Load services
async function loadServices() {
    try {
        const response = await fetch(`${API_BASE}/services`);
        const data = await response.json();
        
        if (response.ok) {
            displayServices(data.services);
        } else {
            console.error('Failed to load services:', data);
        }
        
    } catch (error) {
        console.error('Error loading services:', error);
    }
}

// Display services in table
function displayServices(services) {
    const tableBody = document.getElementById('servicesTable');
    tableBody.innerHTML = '';
    
    services.forEach(service => {
        const row = document.createElement('tr');
        
        const serviceDID = service.service_did 
            ? (service.service_did.length > 30 
                ? service.service_did.substring(0, 15) + '...' + service.service_did.substring(service.service_did.length - 15)
                : service.service_did)
            : 'Not available';
            
        row.innerHTML = `
            <td><strong>${service.service_name}</strong></td>
            <td>${service.department}</td>
            <td><code>${serviceDID}</code></td>
            <td>${service.processing_time}</td>
            <td>${service.fees}</td>
            <td>
                <span class="status ${service.is_active ? 'approved' : 'rejected'}">
                    ${service.is_active ? '✅ Active' : '❌ Inactive'}
                </span>
            </td>
        `;
        
        tableBody.appendChild(row);
    });
}

// Close modal
function closeModal(modalId) {
    document.getElementById(modalId).style.display = 'none';
    currentKYCRequest = null;
    currentServiceRequest = null;
}

// Close modal when clicking outside
window.onclick = function(event) {
    const kycModal = document.getElementById('kycModal');
    const serviceModal = document.getElementById('serviceModal');
    
    if (event.target === kycModal) {
        closeModal('kycModal');
    }
    if (event.target === serviceModal) {
        closeModal('serviceModal');
    }
}

// Utility function to truncate text
function truncateText(text, maxLength = 30) {
    if (!text || text.length <= maxLength) return text;
    return text.substring(0, 15) + '...' + text.substring(text.length - 15);
}

// Export functions for global access
window.showTab = showTab;
window.reviewKYC = reviewKYC;
window.processKYC = processKYC;
window.reviewServiceRequest = reviewServiceRequest;
window.processServiceRequest = processServiceRequest;
window.closeModal = closeModal;
window.initializeGovernmentPortal = initializeGovernmentPortal;

console.log('✅ Government Portal Operations Loaded');
