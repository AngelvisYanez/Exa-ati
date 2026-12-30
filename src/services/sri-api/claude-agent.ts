import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { actionSchema, agentConfig, agentFailure, agentInput, agentInstructions, createAgentQueue, readAgentReply, runAgentProcess, type AgentOptions } from './agent-process';

export function claudeAgentConfig() {
  return agentConfig(process.env.CLAUDE_AGENT_BIN, process.env.CLAUDE_AGENT_CONFIG_DIR);
}

const agentReply = z.object({
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
});
const enqueue = createAgentQueue();

export async function runClaudeAgent(options: AgentOptions) {
  const config = claudeAgentConfig();
  if (!config) throw new Error('Claude Agent no está configurado en el servidor.');

  const args = ['-p', '--output-format', 'json', '--restricted', '--strict-mcp-config',
    '--no-session-persistence', '--disable-slash-commands', '--system-prompt-snapshot', 'off',
    '--tools', '', '--max-turns', '3', '--system-prompt', agentInstructions(options)];
  if (options.model) args.push('--model', options.model);
  if (options.tools?.length) args.push('--json-schema', JSON.stringify(actionSchema));

  return enqueue(async () => {
    let cwd: string | undefined;
    try {
      cwd = await mkdtemp(join(tmpdir(), 'exa-ati-claude-'));
      const stdout = await runAgentProcess(config.bin, args, cwd, {
        NODE_ENV: 'production',
        HOME: cwd,
        PATH: '/usr/bin:/bin',
        CLAUDE_CONFIG_DIR: config.configDir,
        DISABLE_AUTOUPDATER: '1',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        CLAUDE_CODE_DISABLE_ARTIFACT: '1',
        ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
      }, agentInput(options), options.timeout);
      const reply = agentReply.parse(JSON.parse(stdout));
      if (reply.is_error) throw agentFailure(stdout);
      return readAgentReply(options.tools, options.tools?.length ? reply.structured_output : reply.result);
    } finally {
      if (cwd) await rm(cwd, { recursive: true, force: true });
    }
  });
}
