# K6 SLP FAST Login Performance Test

This project contains k6 performance tests for the SLP FAST login page at `https://caraga-slpfast-staging.dswd.gov.ph/slp-fast/login`.

## Prerequisites

- [k6](https://k6.io/docs/getting-started/installation/) installed on your system
- [Node.js](https://nodejs.org/) (for Excel report generation)

## Installation

1. Install k6 following the [official installation guide](https://k6.io/docs/getting-started/installation/)
2. Install Node.js dependencies:
   ```bash
   npm install
   ```

## Configuration

Before running the tests, you may need to configure login credentials. You can do this in two ways:

1. **Environment Variables** (Recommended):
   ```bash
   # Windows PowerShell
   $env:USERNAME="your_username"
   $env:PASSWORD="your_password"
   
   # Windows CMD
   set USERNAME=your_username
   set PASSWORD=your_password
   
   # Linux/Mac
   export USERNAME="your_username"
   export PASSWORD="your_password"
   ```

2. **Edit the script directly**: Modify the `LOGIN_CREDENTIALS` object in `login-test.js`

## Running Tests

### Basic Test Run
```bash
k6 run login-test.js
```

### Using npm scripts
```bash
# Smoke test (1 user, 30 seconds)
npm run test:smoke

# Load test (default configuration)
npm run test:load

# Stress test (higher load)
npm run test:stress
```

### Custom Test Run
```bash
# Run with custom virtual users and duration
k6 run --vus 10 --duration 60s login-test.js

# Run with custom stages
k6 run --stage 30s:5,1m:5,30s:0 login-test.js
```

## Test Scenarios

The default test includes:
- **Ramp-up**: Gradually increases load from 0 to 10 users over 30 seconds
- **Sustained Load**: Maintains 10 users for 1 minute
- **Peak Load**: Increases to 20 users over 30 seconds
- **Sustained Peak**: Maintains 20 users for 1 minute
- **Ramp-down**: Gradually decreases load to 0 over 30 seconds

## Metrics

The test tracks the following metrics:
- **HTTP Request Duration**: Response time for all HTTP requests
- **HTTP Request Failure Rate**: Percentage of failed requests
- **Login Success Rate**: Percentage of successful login attempts
- **Login Duration**: Time taken for login operations

## Thresholds

The test includes performance thresholds:
- 95% of requests should complete in under 2 seconds
- Error rate should be less than 5%
- Login success rate should be above 95%

## Output

The test generates:
- Console output with real-time metrics
- Summary report at the end
- JSON summary file (`summary.json`)
- **Excel report** (`k6-performance-report-YYYY-MM-DDTHH-MM-SS.xlsx`) - automatically generated after test completion

### Excel Report

The Excel report includes multiple sheets:

1. **Executive Summary**: High-level overview with key metrics and pass/fail status
2. **Detailed Metrics**: Complete breakdown of all k6 metrics with percentiles
3. **Thresholds**: Threshold validation results with pass/fail status
4. **Test Configuration**: Load pattern stages and test settings
5. **HTTP Request Breakdown**: Detailed HTTP timing breakdown (blocked, connecting, sending, waiting, receiving)

To generate the Excel report manually (if you already have a `summary.json` file):
```bash
npm run report
```

## Customization

You can customize the test by modifying:
- `options.stages`: Load pattern and duration
- `options.thresholds`: Performance thresholds
- `LOGIN_CREDENTIALS`: Test user credentials
- Request headers and payloads in the `default` function

## Notes

- The test attempts to handle CSRF tokens if present
- Session cookies are automatically managed
- The test follows redirects after successful login
- Adjust the form field names (`username`, `password`) if they differ in the actual implementation
