/**
 * robots.txt, as the AI crawlers it welcomes read it.
 *
 * llms.txt is written by the server when it is asked for, so its words are
 * held where they are made: server/llmsHub.test.ts for the hub's file,
 * server/upMachineFiles.test.ts for United Planet's, and
 * server/machineFileRoutes.test.ts for which host gets which.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { isAllowed, parseRobotsTxt } from './test-fixtures/robotsTxt';

describe('AI Accessibility Files Content', () => {
  it('should have a robots.txt that welcomes AI crawlers', () => {
    const content = readFileSync(
      resolve(__dirname, '../client/public/robots.txt'),
      'utf-8'
    );
    const robots = parseRobotsTxt(content);

    // Should welcome AI crawlers in words a person can read.
    //
    // A welcome sentence, or a group named after a crawler, can be present
    // while the rules say something else, so the checks below ask the rules.
    // The file holds one group, for every crawler, and server/robots.test.ts
    // asks it about everything else.
    const comments = content.split('\n').filter((line) => line.startsWith('#')).join(' ');
    expect(comments).toMatch(/AI search and AI training crawlers[^.]*welcome/);

    for (const crawler of ['GPTBot', 'ClaudeBot', 'Claude-Web', 'PerplexityBot', 'Google-Extended']) {
      // No group of its own: a crawler named in one stops reading the group
      // that carries the rules for every crawler.
      expect(robots.groups.some((group) => group.agents.includes(crawler.toLowerCase())), crawler).toBe(false);
      expect(isAllowed(robots, crawler, '/'), crawler).toBe(true);

      // Should allow the file written for AI assistants, and /llms-full.txt,
      // which answers with a redirect to it.
      expect(isAllowed(robots, crawler, '/llms.txt'), crawler).toBe(true);
      expect(isAllowed(robots, crawler, '/llms-full.txt'), crawler).toBe(true);
    }
  });
});