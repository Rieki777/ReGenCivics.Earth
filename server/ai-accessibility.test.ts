/**
 * Test for AI accessibility file content
 * Tests for: llms.txt, llms-full.txt, and enhanced sitemap content
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { isAllowed, parseRobotsTxt } from './test-fixtures/robotsTxt';

describe('AI Accessibility Files Content', () => {
  it('should have comprehensive llms.txt', () => {
    const content = readFileSync(
      resolve(__dirname, '../client/public/llms.txt'),
      'utf-8'
    );

    // Should contain key sections
    expect(content).toContain('Four Primary Participation Paths');
    expect(content).toContain('Core Philosophical Concepts');
    expect(content).toContain('Token System and Economics');
    expect(content).toContain('Blog Posts List');

    // Should contain key ReGen Civics concepts
    expect(content).toContain('Infinite Game');
    expect(content).toContain('ReGenerative Renaissance');
    expect(content).toContain('HEIST Framework');
    expect(content).toContain('$ReGen');
    expect(content).toContain('RGVoice');

    // Should contain contact information
    expect(content).toContain('Website: https://regencivics.earth');
    expect(content).toContain('YouTube: https://www.youtube.com/@SEEDSRegenerativeEconomies');
  });

  it('should have comprehensive llms-full.txt', () => {
    const content = readFileSync(
      resolve(__dirname, '../client/public/llms-full.txt'),
      'utf-8'
    );

    // Should contain detailed technical information
    expect(content).toContain('Technical Infrastructure');
    expect(content).toContain('Technology Stack');
    expect(content).toContain('Security Model');

    // Should contain expanded FAQ
    expect(content).toContain('Frequently Asked Questions');

    // Hardcoded community statistics were removed (Rye's ruling 2026-09-27:
    // live counts stay in the admin metrics table until they are meaningful).
    expect(content).not.toContain('Community Statistics');

    // Should contain key ReGen Civics concepts
    expect(content).toContain('Infinite Game');
    expect(content).toContain('ReGenerative Renaissance');
    expect(content).toContain('Nine Forms of Capital');
    expect(content).toContain('Crowd Pooling');

    // Should have proper update information.
    //
    // Asserts the SHAPE, not a frozen date. This used to pin the literal
    // string "Last updated: July 2026", so the test failed the moment anyone
    // edited the file and told them to change the date back rather than
    // forward. A stale-date guard that breaks on every update is a guard
    // people learn to edit around.
    expect(content).toMatch(/^# Last updated: (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/m);
  });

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

      // Should allow AI accessibility files
      expect(isAllowed(robots, crawler, '/llms.txt'), crawler).toBe(true);
      expect(isAllowed(robots, crawler, '/llms-full.txt'), crawler).toBe(true);
    }
  });
});