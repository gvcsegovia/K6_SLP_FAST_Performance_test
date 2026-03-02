import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// Custom metrics
const loginSuccessRate = new Rate('login_success');
const loginDuration = new Trend('login_duration');
const individualProjectsSuccessRate = new Rate('individual_projects_success');
const individualProjectsDuration = new Trend('individual_projects_duration');

// Test configuration
export const options = {
  stages: [
    { duration: '30s', target: 10 },  // Ramp up to 10 users over 30 seconds
    { duration: '1m', target: 10 },   // Stay at 10 users for 1 minute
    { duration: '30s', target: 20 },  // Ramp up to 20 users over 30 seconds
    { duration: '1m', target: 20 },   // Stay at 20 users for 1 minute
    { duration: '30s', target: 0 },   // Ramp down to 0 users over 30 seconds
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'], // 95% of requests should be below 2s
    http_req_failed: ['rate<0.05'],     // Error rate should be less than 5%
    login_success: ['rate>0.95'],       // Login success rate should be above 95%
  },
};

const BASE_URL = 'https://caraga-slpfast-staging.dswd.gov.ph/slp-fast';

// Test data - replace with actual credentials or use environment variables
const LOGIN_CREDENTIALS = {
  username: __ENV.USERNAME || 'test_user',
  password: __ENV.PASSWORD || 'test_password',
};

export default function () {
  // Step 1: Load the login page to get session cookies and CSRF token if any
  const loginPageResponse = http.get(`${BASE_URL}/login`);
  
  check(loginPageResponse, {
    'login page loaded successfully': (r) => r.status === 200,
    'login page response time < 2s': (r) => r.timings.duration < 2000,
  });

  // Extract cookies from the login page response
  const cookies = loginPageResponse.cookies;
  
  // Try to extract CSRF token from the page if present
  // This is a common pattern, adjust based on actual implementation
  let csrfToken = '';
  const csrfMatch = loginPageResponse.body.match(/name=["']_token["']\s+value=["']([^"']+)["']/);
  if (csrfMatch) {
    csrfToken = csrfMatch[1];
  }

  // Step 2: Perform login
  const loginStartTime = Date.now();
  
  const loginPayload = {
    username: LOGIN_CREDENTIALS.username,
    password: LOGIN_CREDENTIALS.password,
  };

  // Add CSRF token if found
  if (csrfToken) {
    loginPayload._token = csrfToken;
  }

  const loginResponse = http.post(
    `${BASE_URL}/login`,
    loginPayload,
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Referer': `${BASE_URL}/login`,
      },
      cookies: cookies,
    }
  );

  const loginDurationTime = Date.now() - loginStartTime;
  loginDuration.add(loginDurationTime);

  // Check login response
  const loginSuccess = check(loginResponse, {
    'login request sent': (r) => r.status !== undefined,
    'login response time < 3s': (r) => r.timings.duration < 3000,
    'login successful (status 200 or 302)': (r) => r.status === 200 || r.status === 302,
    'no server errors': (r) => r.status < 500,
  });

  // Check if login was successful by looking for redirect or success indicators
  const isSuccessful = loginResponse.status === 302 || 
                       (loginResponse.status === 200 && 
                        (loginResponse.url.includes('/dashboard') ||
                         loginResponse.url.includes('/home') ||
                         (!loginResponse.body.includes('Invalid') && 
                          !loginResponse.body.includes('incorrect') &&
                          !loginResponse.body.includes('error'))));

  loginSuccessRate.add(isSuccessful);

  // Step 3: If login successful, access a protected page (dashboard)
  if (isSuccessful && loginResponse.status === 302) {
    const redirectUrl = loginResponse.headers.Location;
    if (redirectUrl) {
      const fullRedirectUrl = redirectUrl.startsWith('http') 
        ? redirectUrl 
        : `${BASE_URL}${redirectUrl}`;
      
      const dashboardResponse = http.get(fullRedirectUrl, {
        cookies: loginResponse.cookies,
      });

      check(dashboardResponse, {
        'dashboard page loaded': (r) => r.status === 200,
        'dashboard response time < 2s': (r) => r.timings.duration < 2000,
      });
    }
  }

  // Step 4: Access the Individual Projects page
  const individualProjectsStartTime = Date.now();

  const individualProjectsResponse = http.get(`${BASE_URL}/individual-projects`, {
    cookies: loginResponse.cookies,
  });

  const individualProjectsDurationTime = Date.now() - individualProjectsStartTime;
  individualProjectsDuration.add(individualProjectsDurationTime);

  const individualProjectsSuccess = check(individualProjectsResponse, {
    'individual projects page loaded': (r) => r.status === 200,
    'individual projects response time < 2s': (r) => r.timings.duration < 2000,
    'no server errors on individual projects page': (r) => r.status < 500,
  });

  individualProjectsSuccessRate.add(individualProjectsSuccess);

  // Think time between iterations
  sleep(1);
}

export function handleSummary(data) {
  const summary = {
    'stdout': textSummary(data),
    'summary.json': JSON.stringify(data, null, 2),
  };
  return summary;
}

function textSummary(data) {
  const httpReqs = data.metrics.http_reqs?.values || {};
  const httpReqFailed = data.metrics.http_req_failed?.values || {};
  const httpReqDuration = data.metrics.http_req_duration?.values || {};
  const loginSuccess = data.metrics.login_success?.values || {};
  
  return `
============================================
Login Performance Test Summary
============================================
Total Requests: ${httpReqs.count || 0}
Failed Requests: ${((httpReqFailed.rate || 0) * 100).toFixed(2)}%
Average Response Time: ${(httpReqDuration.avg || 0).toFixed(2)}ms
P95 Response Time: ${(httpReqDuration['p(95)'] || 0).toFixed(2)}ms
P99 Response Time: ${(httpReqDuration['p(99)'] || 0).toFixed(2)}ms
Login Success Rate: ${((loginSuccess.rate || 0) * 100).toFixed(2)}%
============================================
  `;
}
