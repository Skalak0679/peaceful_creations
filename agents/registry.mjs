// The ten agents. Only agents with enabled:true run. Disabled ones are real placeholders with the reason written down,
// so nothing pretends to work. class 'monitor' keeps running under the kill switch; everything else is stopped by it.
import { financeSnapshot } from './agents/finance-snapshot.mjs';
import { uptimeMonitor } from './agents/uptime-monitor.mjs';

const off = (name, why) => ({ name, enabled: false, class: 'creative', why, run: async () => { throw new Error('not built'); } });

export const agents = {
  'finance-snapshot': { name: 'finance-snapshot', enabled: true, class: 'money', everyMinutes: 1440, run: financeSnapshot },
  'uptime-monitor': { name: 'uptime-monitor', enabled: true, class: 'monitor', everyMinutes: 30, run: uptimeMonitor },
  // Not built yet (Phase 4 and later). Each needs the product factory, human-approved prompts, or an approved integration.
  'creative-director': off('creative-director', 'needs approved concept rules and the idea inbox flow'),
  'research': off('research', 'needs an approved search source and a spend cap'),
  'pattern-designer': off('pattern-designer', 'Phase 4: spec format and quilt math library'),
  'quality-assurance': off('quality-assurance', 'Phase 4: independent verifier; generator and verifier scripts must be recovered or rebuilt'),
  'publishing': off('publishing', 'Phase 5: only after QA pass and owner approval (autonomy stage A)'),
  'marketing': off('marketing', 'drafts only; posting needs approved API access'),
  'customer-support': off('customer-support', 'answers only from verified facts; needs a business mailbox API'),
  'operations': off('operations', 'folded into the orchestrator, finance snapshot and uptime monitor for now'),
};
