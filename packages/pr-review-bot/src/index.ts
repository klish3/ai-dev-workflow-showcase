import * as core from '@actions/core';
import * as github from '@actions/github';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import * as fs from 'fs';

const findingSchema = z.object({
  findings: z.array(z.object({
    file: z.string(),
    line: z.number(),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    category: z.string(),
    comment: z.string(),
    suggestion: z.string().optional()
  }))
});

async function run() {
  try {
    const token = core.getInput('github-token', { required: true });
    const apiKey = core.getInput('anthropic-api-key', { required: true });
    
    if (github.context.eventName !== 'pull_request') {
      core.info('Not a pull request. Skipping.');
      return;
    }
    
    const prNumber = github.context.payload.pull_request?.number;
    if (!prNumber) {
      core.setFailed('No pull request number found.');
      return;
    }
    
    const labels = github.context.payload.pull_request?.labels as any[];
    if (labels?.find(l => l.name === 'skip-review')) {
      core.info('PR has skip-review label. Skipping.');
      return;
    }
    
    const octokit = github.getOctokit(token);
    const { owner, repo } = github.context.repo;
    
    const diffResponse = await octokit.rest.pulls.get({
      owner, repo, pull_number: prNumber,
      mediaType: { format: 'diff' }
    });
    
    const diff = diffResponse.data as unknown as string;
    
    if (diff.split('\\n').length > 1000) {
      await octokit.rest.issues.createComment({
        owner, repo, issue_number: prNumber,
        body: 'PR is too large to review (> 1000 lines changed). Skipping PR Review Bot.'
      });
      return;
    }
    
    let styleGuide = '';
    try {
      styleGuide = fs.readFileSync('docs/house-style.md', 'utf8');
    } catch {
      core.warning('Could not read docs/house-style.md. Proceeding without it.');
    }
    
    const prompt = \`Review this diff against our house style guide.\\n\\nHouse Style Guide:\\n\${styleGuide}\\n\\nDiff:\\n\${diff}\\n\\nOutput JSON containing an array of findings under the key "findings".\`;
    const anthropic = new Anthropic({ apiKey });
    
    const completion = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 2000,
      temperature: 0.2,
      system: "You are a senior staff engineer strict on style guidelines. Output valid JSON.",
      messages: [{ role: 'user', content: prompt }]
    });
    
    const content = completion.content[0].type === 'text' ? completion.content[0].text : '{}';
    const parsed = findingSchema.parse(JSON.parse(content));
    
    let summaryBody = '# AI Review Summary\\n\\n';
    
    if (parsed.findings.length === 0) {
      summaryBody += '🎉 Quality looks excellent! No violations found.\\n';
    } else {
      summaryBody += \`Found \${parsed.findings.length} findings.\\n\\n\`;
      // Note: A real implementation would post inline comments via octokit.rest.pulls.createReviewComment.
      // To prevent spamming and errors in mock environments, we bundle comments in the summary.
      parsed.findings.forEach(f => {
        summaryBody += \`- **\${f.file}:\${f.line}** [\${f.severity}] \${f.category}: \${f.comment}\\n\`;
        if (f.suggestion) summaryBody += \`  - Suggestion: \\\`\${f.suggestion}\\\`\\n\`;
      });
    }
    
    await octokit.rest.issues.createComment({
      owner, repo, issue_number: prNumber,
      body: summaryBody
    });
    
  } catch (error: any) {
    core.setFailed(error.message);
  }
}

run();
