const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

// Read the k6 summary JSON file
const summaryFile = path.join(__dirname, 'summary.json');

if (!fs.existsSync(summaryFile)) {
  console.error('Error: summary.json not found. Please run the k6 test first.');
  process.exit(1);
}

const summaryData = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));

// Create a new workbook
const workbook = XLSX.utils.book_new();

// ===== Sheet 1: Executive Summary =====
const executiveSummary = [
  ['SLP FAST Login Performance Test Report'],
  [''],
  ['Test Information'],
  ['Test URL', 'https://caraga-slpfast-staging.dswd.gov.ph/slp-fast/login'],
  ['Test Date', new Date().toLocaleString()],
  ['Test Duration', formatDuration(summaryData.state.testRunDurationMs)],
  [''],
  ['Overall Results'],
  ['Metric', 'Value', 'Status'],
];

// Extract key metrics
const httpReqs = summaryData.metrics.http_reqs?.values || {};
const httpReqFailed = summaryData.metrics.http_req_failed?.values || {};
const httpReqDuration = summaryData.metrics.http_req_duration?.values || {};
const loginSuccess = summaryData.metrics.login_success?.values || {};
const loginDuration = summaryData.metrics.login_duration?.values || {};

// Calculate status for thresholds
const getStatus = (value, threshold, isLessThan = true) => {
  if (isLessThan) {
    return value <= threshold ? 'PASS' : 'FAIL';
  } else {
    return value >= threshold ? 'PASS' : 'FAIL';
  }
};

executiveSummary.push(
  ['Total Requests', httpReqs.count || 0, ''],
  ['Failed Requests (%)', ((httpReqFailed.rate || 0) * 100).toFixed(2) + '%', 
   getStatus((httpReqFailed.rate || 0) * 100, 5, true)],
  ['Average Response Time (ms)', (httpReqDuration.avg || 0).toFixed(2), ''],
  ['P50 Response Time (ms)', (httpReqDuration.med || 0).toFixed(2), ''],
  ['P90 Response Time (ms)', (httpReqDuration['p(90)'] || 0).toFixed(2), ''],
  ['P95 Response Time (ms)', (httpReqDuration['p(95)'] || 0).toFixed(2), 
   getStatus(httpReqDuration['p(95)'] || 0, 2000, true)],
  ['P99 Response Time (ms)', (httpReqDuration['p(99)'] || 0).toFixed(2), ''],
  ['Min Response Time (ms)', (httpReqDuration.min || 0).toFixed(2), ''],
  ['Max Response Time (ms)', (httpReqDuration.max || 0).toFixed(2), ''],
  ['Login Success Rate (%)', ((loginSuccess.rate || 0) * 100).toFixed(2) + '%',
   getStatus((loginSuccess.rate || 0) * 100, 95, false)],
  ['Average Login Duration (ms)', (loginDuration.avg || 0).toFixed(2), ''],
  ['P95 Login Duration (ms)', (loginDuration['p(95)'] || 0).toFixed(2), '']
);

const ws1 = XLSX.utils.aoa_to_sheet(executiveSummary);
XLSX.utils.book_append_sheet(workbook, ws1, 'Executive Summary');

// ===== Sheet 2: Detailed Metrics =====
const detailedMetrics = [
  ['Metric Name', 'Type', 'Count', 'Rate', 'Min', 'Max', 'Avg', 'Med', 'P90', 'P95', 'P99'],
];

// Add all metrics
Object.keys(summaryData.metrics).forEach(metricName => {
  const metric = summaryData.metrics[metricName];
  const values = metric.values || {};
  
  detailedMetrics.push([
    metricName,
    metric.type || '',
    values.count || '',
    values.rate !== undefined ? values.rate.toFixed(4) : '',
    values.min !== undefined ? values.min.toFixed(2) : '',
    values.max !== undefined ? values.max.toFixed(2) : '',
    values.avg !== undefined ? values.avg.toFixed(2) : '',
    values.med !== undefined ? values.med.toFixed(2) : '',
    values['p(90)'] !== undefined ? values['p(90)'].toFixed(2) : '',
    values['p(95)'] !== undefined ? values['p(95)'].toFixed(2) : '',
    values['p(99)'] !== undefined ? values['p(99)'].toFixed(2) : '',
  ]);
});

const ws2 = XLSX.utils.aoa_to_sheet(detailedMetrics);
XLSX.utils.book_append_sheet(workbook, ws2, 'Detailed Metrics');

// ===== Sheet 3: Thresholds =====
const thresholds = [
  ['Threshold Name', 'Threshold Value', 'Actual Value', 'Status'],
];

if (summaryData.root_group && summaryData.root_group.thresholds) {
  Object.keys(summaryData.root_group.thresholds).forEach(thresholdName => {
    const threshold = summaryData.root_group.thresholds[thresholdName];
    threshold.forEach(t => {
      const metricName = thresholdName;
      const metric = summaryData.metrics[metricName];
      const values = metric?.values || {};
      
      // Parse threshold expression (e.g., "p(95)<2000")
      const thresholdExpr = t.threshold || '';
      let actualValue = '';
      let status = 'N/A';
      
      if (thresholdExpr.includes('p(95)')) {
        actualValue = values['p(95)'] || 0;
        const thresholdValue = thresholdExpr.match(/[<>]=?\s*(\d+)/)?.[1] || '';
        if (thresholdExpr.includes('<')) {
          status = actualValue < parseFloat(thresholdValue) ? 'PASS' : 'FAIL';
        } else if (thresholdExpr.includes('>')) {
          status = actualValue > parseFloat(thresholdValue) ? 'PASS' : 'FAIL';
        }
      } else if (thresholdExpr.includes('rate')) {
        actualValue = (values.rate || 0) * 100;
        const thresholdValue = thresholdExpr.match(/[<>]=?\s*([\d.]+)/)?.[1] || '';
        if (thresholdExpr.includes('<')) {
          status = actualValue < parseFloat(thresholdValue) ? 'PASS' : 'FAIL';
        } else if (thresholdExpr.includes('>')) {
          status = actualValue > parseFloat(thresholdValue) ? 'PASS' : 'FAIL';
        }
      }
      
      thresholds.push([
        thresholdName,
        thresholdExpr,
        actualValue !== '' ? actualValue.toFixed(2) : 'N/A',
        status,
      ]);
    });
  });
} else {
  thresholds.push(['No thresholds defined', '', '', '']);
}

const ws3 = XLSX.utils.aoa_to_sheet(thresholds);
XLSX.utils.book_append_sheet(workbook, ws3, 'Thresholds');

// ===== Sheet 4: Test Configuration =====
const testConfig = [
  ['Test Configuration'],
  [''],
  ['Load Pattern'],
];

if (summaryData.root_group && summaryData.root_group.options && summaryData.root_group.options.stages) {
  testConfig.push(['Stage', 'Duration', 'Target VUs']);
  summaryData.root_group.options.stages.forEach((stage, index) => {
    testConfig.push([
      `Stage ${index + 1}`,
      stage.duration || '',
      stage.target || '',
    ]);
  });
} else {
  testConfig.push(['No stages defined', '', '']);
}

testConfig.push(['', '', '']);
testConfig.push(['Other Configuration']);
testConfig.push(['Max VUs', summaryData.state.vus || '']);
testConfig.push(['Total Iterations', summaryData.state.iterations || '']);

const ws4 = XLSX.utils.aoa_to_sheet(testConfig);
XLSX.utils.book_append_sheet(workbook, ws4, 'Test Configuration');

// ===== Sheet 5: HTTP Request Breakdown =====
const httpBreakdown = [
  ['Request Type', 'Count', 'Failed', 'Failed %', 'Avg Duration (ms)', 'P95 Duration (ms)', 'P99 Duration (ms)'],
];

// Extract HTTP request metrics
const httpReqBlocked = summaryData.metrics.http_req_blocked?.values || {};
const httpReqConnecting = summaryData.metrics.http_req_connecting?.values || {};
const httpReqReceiving = summaryData.metrics.http_req_receiving?.values || {};
const httpReqSending = summaryData.metrics.http_req_sending?.values || {};
const httpReqTlsHandshaking = summaryData.metrics.http_req_tls_handshaking?.values || {};
const httpReqWaiting = summaryData.metrics.http_req_waiting?.values || {};

httpBreakdown.push([
  'Total HTTP Requests',
  httpReqs.count || 0,
  (httpReqs.count || 0) * (httpReqFailed.rate || 0),
  ((httpReqFailed.rate || 0) * 100).toFixed(2) + '%',
  (httpReqDuration.avg || 0).toFixed(2),
  (httpReqDuration['p(95)'] || 0).toFixed(2),
  (httpReqDuration['p(99)'] || 0).toFixed(2),
]);

httpBreakdown.push(['', '', '', '', '', '', '']);
httpBreakdown.push(['Timing Breakdown (ms)', '', '', '', '', '', '']);
httpBreakdown.push([
  'Blocked',
  '',
  '',
  '',
  (httpReqBlocked.avg || 0).toFixed(2),
  (httpReqBlocked['p(95)'] || 0).toFixed(2),
  (httpReqBlocked['p(99)'] || 0).toFixed(2),
]);
httpBreakdown.push([
  'Connecting',
  '',
  '',
  '',
  (httpReqConnecting.avg || 0).toFixed(2),
  (httpReqConnecting['p(95)'] || 0).toFixed(2),
  (httpReqConnecting['p(99)'] || 0).toFixed(2),
]);
httpBreakdown.push([
  'TLS Handshaking',
  '',
  '',
  '',
  (httpReqTlsHandshaking.avg || 0).toFixed(2),
  (httpReqTlsHandshaking['p(95)'] || 0).toFixed(2),
  (httpReqTlsHandshaking['p(99)'] || 0).toFixed(2),
]);
httpBreakdown.push([
  'Sending',
  '',
  '',
  '',
  (httpReqSending.avg || 0).toFixed(2),
  (httpReqSending['p(95)'] || 0).toFixed(2),
  (httpReqSending['p(99)'] || 0).toFixed(2),
]);
httpBreakdown.push([
  'Waiting',
  '',
  '',
  '',
  (httpReqWaiting.avg || 0).toFixed(2),
  (httpReqWaiting['p(95)'] || 0).toFixed(2),
  (httpReqWaiting['p(99)'] || 0).toFixed(2),
]);
httpBreakdown.push([
  'Receiving',
  '',
  '',
  '',
  (httpReqReceiving.avg || 0).toFixed(2),
  (httpReqReceiving['p(95)'] || 0).toFixed(2),
  (httpReqReceiving['p(99)'] || 0).toFixed(2),
]);

const ws5 = XLSX.utils.aoa_to_sheet(httpBreakdown);
XLSX.utils.book_append_sheet(workbook, ws5, 'HTTP Request Breakdown');

// Apply formatting to sheets
const headerStyle = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '4472C4' } },
  alignment: { horizontal: 'center', vertical: 'center' },
};

// Write the Excel file
const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
const excelFileName = `k6-performance-report-${timestamp}.xlsx`;
const excelFilePath = path.join(__dirname, excelFileName);

XLSX.writeFile(workbook, excelFilePath);

console.log(`\n✅ Excel report generated successfully: ${excelFileName}`);
console.log(`📊 Report location: ${excelFilePath}\n`);

// Helper function to format duration
function formatDuration(ms) {
  if (!ms) return 'N/A';
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}
