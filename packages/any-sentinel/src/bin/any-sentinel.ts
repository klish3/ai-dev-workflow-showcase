#!/usr/bin/env node
import { Command } from 'commander';
import { scanForAny } from '../index.js';
import * as fs from 'fs';

const program = new Command();

program
  .name('any-sentinel')
  .description('Scan a TS codebase and use an LLM call to classify every any usage.')
  .argument('<dir>', 'Directory to scan')
  .option('-f, --format <format>', 'Output format (markdown or json)', 'markdown')
  .option('-r, --report <file>', 'Output report file')
  .action(async (dir, options) => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error('ANTHROPIC_API_KEY is missing');
      process.exit(2);
    }
    
    console.log(`Scanning \${dir} for any usages...`);
    const reports = await scanForAny(dir, apiKey);
    
    const hasLazy = reports.some(r => r.classification.classification === 'lazy');
    
    if (options.format === 'json') {
      const out = JSON.stringify(reports, null, 2);
      if (options.report) fs.writeFileSync(options.report, out);
      else console.log(out);
    } else {
      // Markdown
      let md = '# Any-Sentinel Report\\n\\n';
      reports.forEach(r => {
        md += \`## \${r.file}:\${r.line}\\n\`;
        md += \`- **Classification:** \${r.classification.classification}\\n\`;
        if (r.classification.reason) md += \`- **Reason:** \${r.classification.reason}\\n\`;
        if (r.classification.suggestedReplacement) md += \`- **Suggestion:** \${r.classification.suggestedReplacement}\\n\`;
        md += \`\\n\` + \`\`\`ts\\n\${r.snippet}\\n\`\`\` + \`\\n\\n\`;
      });
      if (options.report) fs.writeFileSync(options.report, md);
      else console.log(md);
    }
    
    process.exit(hasLazy ? 1 : 0);
  });

program.parse(process.argv);
