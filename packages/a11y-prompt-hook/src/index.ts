import { execSync } from 'child_process';
import Anthropic from '@anthropic-ai/sdk';
import * as fs from 'fs';
import { componentAudit } from '@tawanda/prompt-library';

export async function runA11yAudit(apiKey: string): Promise<boolean> {
  const anthropic = new Anthropic({ apiKey });

  const stagedFiles = execSync('git diff --cached --name-only --diff-filter=ACM').toString().split('\\n').filter(Boolean);
  const tsxFiles = stagedFiles.filter(f => f.endsWith('.tsx'));
  
  if (tsxFiles.length === 0) {
    console.log('No .tsx files staged. Skipping a11y audit.');
    return true;
  }
  
  let blockCommit = false;
  
  for (const file of tsxFiles) {
    console.log(`Auditing \${file} for accessibility...`);
    const content = fs.readFileSync(file, 'utf8');
    
    try {
      const promptText = componentAudit.renderUserMessage({ sourceCode: content });
      const completion = await anthropic.messages.create({
        model: componentAudit.modelConfig.model as any,
        max_tokens: componentAudit.modelConfig.maxTokens,
        temperature: componentAudit.modelConfig.temperature,
        system: componentAudit.systemPrompt,
        messages: [{ role: 'user', content: promptText }]
      });
      
      const responseText = completion.content[0].type === 'text' ? completion.content[0].text : '{}';
      const parsed = componentAudit.outputSchema.parse(JSON.parse(responseText));
      
      if (parsed.findings.length > 0) {
        console.warn(`\\nFindings in \${file}:`);
        for (const finding of parsed.findings) {
          console.warn(`[\${finding.severity.toUpperCase()}] \${finding.issue}`);
          console.warn(`  ↳ \${finding.remediation}`);
          if (finding.severity === 'high' || finding.severity === 'critical') {
            blockCommit = true;
          }
        }
      } else {
        console.log(`✓ \${file} passed.`);
      }
    } catch (e) {
      console.error(`Failed to audit \${file}`, e);
    }
  }
  
  return !blockCommit;
}
