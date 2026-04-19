import { Project, Node, SyntaxKind } from 'ts-morph';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import * as fs from 'fs';
import * as path from 'path';

export const AnyClassificationSchema = z.object({
  classification: z.enum(['legitimate_escape', 'lazy']),
  reason: z.string().optional(),
  suggestedReplacement: z.string().optional(),
});

export type AnyReport = {
  file: string;
  line: number;
  snippet: string;
  classification: z.infer<typeof AnyClassificationSchema>;
};

export async function scanForAny(projectDir: string, apiKey: string): Promise<AnyReport[]> {
  const project = new Project({
    tsConfigFilePath: path.join(projectDir, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: true,
  });
  
  project.addSourceFilesAtPaths([path.join(projectDir, 'src/**/*.ts'), path.join(projectDir, 'src/**/*.tsx')]);
  
  const anyUsages: Array<{ file: string; line: number; snippet: string }> = [];
  
  project.getSourceFiles().forEach(sourceFile => {
    sourceFile.forEachDescendant(node => {
      if (node.getKind() === SyntaxKind.AnyKeyword) {
        const startLine = sourceFile.getLineAndColumnAtPos(node.getStart()).line;
        const parentSnippet = node.getParent()?.getText() || node.getText();
        anyUsages.push({ file: sourceFile.getFilePath(), line: startLine, snippet: parentSnippet });
      }
    });
  });

  const anthropic = new Anthropic({ apiKey });
  const reports: AnyReport[] = [];

  for (const usage of anyUsages) {
    // In a real app we'd batch, but here we do 1:1 for simplicity
    const prompt = \`Analyze this TypeScript 'any' usage:
File: \${usage.file}
Line: \${usage.line}
Snippet: \${usage.snippet}

Return JSON with "classification" ("legitimate_escape" or "lazy"), "reason", and if lazy, a "suggestedReplacement".\`;

    try {
      const completion = await anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 300,
        temperature: 0.1,
        system: "You are a TS expert checking 'any' types. Output only JSON matching the requested schema.",
        messages: [{ role: 'user', content: prompt }]
      });
      
      const content = completion.content[0].type === 'text' ? completion.content[0].text : '{}';
      const parsed = AnyClassificationSchema.parse(JSON.parse(content));
      
      reports.push({ ...usage, classification: parsed });
    } catch (err) {
      console.warn("Failed to classify an 'any' usage", usage.file);
      // Fallback
      reports.push({
        ...usage,
        classification: { classification: 'lazy', suggestedReplacement: 'unknown', reason: 'Failed API call' }
      });
    }
  }

  return reports;
}
