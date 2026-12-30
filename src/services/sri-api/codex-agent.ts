import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { actionSchema, agentConfig, agentInput, agentInstructions, createAgentQueue, readAgentReply, runAgentProcess, type AgentOptions } from './agent-process';

export function codexAgentConfig() {
  return agentConfig(process.env.CODEX_AGENT_BIN, process.env.CODEX_AGENT_HOME);
}

const enqueue = createAgentQueue();

export async function runCodexAgent(options: AgentOptions) {
  const config = codexAgentConfig();
  if (!config) throw new Error('ChatGPT (Codex) no está configurado en el servidor.');

  return enqueue(async () => {
    let cwd: string | undefined;
    try {
      cwd = await mkdtemp(join(tmpdir(), 'exa-ati-codex-'));
      const responsePath = join(cwd, 'response.txt');
      const args = ['exec', '--json', '--sandbox', 'read-only', '--ephemeral', '--ignore-user-config',
        '--ignore-rules', '--skip-git-repo-check', '--output-last-message', responsePath,
        '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
        '--disable', 'remote_plugin', '--disable', 'multi_agent', '--disable', 'in_app_browser',
        '-c', 'web_search="disabled"', '-c', 'approval_policy="never"',
        '-c', `developer_instructions=${JSON.stringify(agentInstructions(options))}`];
      if (options.model) args.push('--model', options.model);
      if (options.tools?.length) {
        const schemaPath = join(cwd, 'response-schema.json');
        await writeFile(schemaPath, JSON.stringify(actionSchema), { mode: 0o600 });
        args.push('--output-schema', schemaPath);
      }
      args.push('-');

      await runAgentProcess(config.bin, args, cwd, {
        NODE_ENV: 'production',
        HOME: cwd,
        PATH: `${dirname(config.bin)}:/usr/bin:/bin`,
        CODEX_HOME: config.configDir,
      }, agentInput(options), options.timeout);
      const result = await readFile(responsePath, 'utf8');
      return readAgentReply(options.tools, options.tools?.length ? JSON.parse(result) : result);
    } finally {
      if (cwd) await rm(cwd, { recursive: true, force: true });
    }
  });
}
