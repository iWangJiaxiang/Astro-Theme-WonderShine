import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';

// Match the pinned CLI's milestones. Never forward a line: even an error or
// success message can contain a signed URL, credentials or project metadata.
const milestones = [
  [/Using provided API token for deployment/, 'project lookup'],
  [/Validating API endpoint/, 'API validation'],
  [/Using Project ID:/, 'project resolved'],
  [/Uploading (folder|zip file) to EdgeOne COS/, 'COS upload'],
  [/Uploading zip file to COS|Uploading file|uploadFilesBatch/, 'COS transfer'],
  [/Creating deployment in production/i, 'create deployment'],
  [/Created deployment with Deployment ID:|Waiting for deployment to complete/, 'poll deployment'],
];

const failures = [
  [/AUTHENTICATION_FAILED|AuthFailure|Unauthorized|permission denied|AccessDenied/i, 'authorization rejected'],
  [/PROJECT_NOT_FOUND/, 'project not found'],
  [/WORKSPACE_MISMATCH|different zone|does not match the token/i, 'workspace mismatch'],
  [/zone is (paused|not active)|站点状态异常/i, 'zone unavailable'],
  [/does not support direct folder/, 'project requires direct upload'],
  [/PROJECT_LOOKUP_FAILED/, 'project lookup failed'],
  [/Invalid EDGEONE_PAGES_API_TOKEN/, 'API validation failed (check connectivity and token)'],
  [/getCosTempToken|DescribePagesCosTempToken|COS temp token/, 'COS credential request failed'],
  [/Error uploading|Batch upload failed|Error: RequestTimeout/, 'COS transfer failed'],
  [/Failed to create deployment|CreatePagesDeployment failed/, 'deployment creation failed'],
  [/Deployment failed with status/, 'platform deployment failed'],
  [/Cannot find module|MODULE_NOT_FOUND/, 'CLI dependency missing'],
  [/zone is creating|站点正在创建中/i, 'zone pending'],
  [/quota|limit exceeded|LimitExceeded/i, 'quota exceeded'],
  [/certificate|TLS handshake/i, 'TLS error'],
  [/timeout|timed out|socket hang up|fetch failed/i, 'network timeout or connection failure'],
];

const transient = /\b(UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_SOCKET|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|EPIPE)\b/;
const deploymentId = /^dp[a-z0-9]{6,30}$/;

export function diagnoseMakersLine(line) {
  const details = [];
  const networkCode = line.match(transient)?.[0];
  if (networkCode) details.push(networkCode);
  for (const match of line.matchAll(/(?:HTTP |status code |API request failed \()([45]\d\d)\b/gi)) {
    details.push(`HTTP ${match[1]}`);
  }
  for (const [pattern, description] of failures) {
    if (pattern.test(line)) details.push(description);
  }
  return details;
}

export function canRetryMakers(stage, details) {
  // Once creation may have started a timeout can mean a lost acknowledgement.
  if (!['link', 'project lookup', 'API validation', 'project resolved', 'COS upload', 'COS transfer'].includes(stage)) return false;
  if (details.some(detail => /rejected|mismatch|quota|not found|HTTP 40[13]/.test(detail))) return false;
  // The Makers gateway can time out with HTTP 522 before link emits any JSON.
  return details.some(detail => transient.test(detail) ||
    /network timeout|project lookup failed|HTTP (408|429|502|503|504|522|524)/.test(detail));
}

export function canVerifyAfterPollTimeout({ stage, details, createdId, report, projectId }) {
  if (stage !== 'poll deployment' || !deploymentId.test(createdId) || !report?.status) return false;
  if (report.projectId !== undefined && report.projectId !== projectId) return false;
  if (report.deploymentId !== undefined && report.deploymentId !== createdId) return false;
  return details.size === 1 && (details.has('HTTP 522') || details.has('HTTP 524'));
}

export async function runMakers(command, args) {
  const { EDGEONE_PROJECT, EDGEONE_API_TOKEN, EDGEONE_PROJECT_ID, RUNNER_TEMP } = process.env;
  const cli = join(RUNNER_TEMP, 'eo/node_modules/.bin/edgeone');
  const network = new URL('./edgeone-network.mjs', import.meta.url);
  for (let attempt = 1; attempt <= 3; attempt++) {
    let stage = command;
    let started = Date.now();
    let report;
    const createdIds = new Set();
    let creationStarted = false;
    const details = new Set();
    console.log(`EdgeOne ${command} (attempt ${attempt}/3)`);
    const child = spawn(process.execPath, [
      '--import', network.href, cli, 'makers', command, ...args,
      '--name', EDGEONE_PROJECT, '--token', EDGEONE_API_TOKEN, '--json',
    ], { env: { ...process.env, EDGEONE_CLS_DISABLE: '1' }, timeout: 240_000 });
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', raw => {
        const line = stripVTControlCharacters(raw).trim();
        if (stream === child.stdout && line.startsWith('{')) {
          try {
            const parsed = JSON.parse(line);
            if (parsed?.status) report = parsed;
          } catch {
            // Progress and incomplete output are not JSON reports.
          }
        }
        const next = milestones.find(([pattern]) => pattern.test(line))?.[1];
        if (next && next !== stage) {
          // Only a timeout during polling can trigger live verification.
          details.clear();
          if (next === 'create deployment' || next === 'poll deployment') creationStarted = true;
          console.log(`EdgeOne ${stage} (${Date.now() - started} ms) → ${next}`);
          stage = next;
          started = Date.now();
        }
        const created = line.match(/Created deployment with Deployment ID: (\S+)$/)?.[1];
        if (deploymentId.test(created)) {
          createdIds.add(created);
          console.log(`EdgeOne deployment ID: ${created}`);
        }
        const diagnostics = diagnoseMakersLine(line);
        for (const detail of diagnostics) details.add(detail);
        if (/^Makers (China|Global) API: /.test(line)) {
          const region = line.startsWith('Makers China') ? 'China' : 'Global';
          console.log(`EdgeOne ${region} API probe: ${diagnostics.join(', ')}`);
        }
      });
    }
    const [exit, signal] = await once(child, 'close').catch(() => {
      // Node's spawn error contains the full argument list, including the token.
      throw new Error('Could not start the EdgeOne CLI.');
    });
    console.log(`EdgeOne ${stage} (${Date.now() - started} ms), exit ${exit ?? signal}`);
    const [createdId] = createdIds;
    if (createdIds.size > 1 || (createdId && report?.deploymentId && report.deploymentId !== createdId)) {
      throw new Error('EdgeOne reported conflicting deployment IDs.');
    }
    if (exit === 0 && report?.status === 'success') {
      if (report.projectId !== EDGEONE_PROJECT_ID) throw new Error('Check the Canary project ID and token workspace.');
      if (command === 'deploy' && !deploymentId.test(report.deploymentId)) {
        throw new Error('Missing or invalid EdgeOne deployment ID.');
      }
      return report;
    }
    for (const field of [report?.errorCode, report?.error]) {
      if (typeof field !== 'string') continue;
      for (const detail of diagnoseMakersLine(field)) details.add(detail);
    }
    if (!report) details.add('no JSON report');
    const reason = [...details].join(', ') || 'unrecognized CLI error (details withheld)';
    const message = `EdgeOne ${command} failed during ${stage}: ${reason}`;
    // A manual redeploy must be confirmed by Makers. An earlier upload could
    // already serve the same build and commit, masking a failed manual request.
    if (command === 'deploy' && process.env.GITHUB_EVENT_NAME === 'push' && !signal &&
        canVerifyAfterPollTimeout({ stage, details, createdId, report, projectId: EDGEONE_PROJECT_ID })) {
      console.warn(`${message}. Verifying the live build without redeploying.`);
      return { status: 'unconfirmed', deploymentId: createdId };
    }
    if (attempt === 3 || creationStarted || report?.deploymentId || !canRetryMakers(stage, [...details])) {
      throw new Error(message);
    }
    console.warn(`${message}. Retrying before deployment creation.`);
    await delay(5000 * attempt);
  }
}
