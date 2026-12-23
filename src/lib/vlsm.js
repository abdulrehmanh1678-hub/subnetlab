// VLSM planner: carve variable-sized subnets out of one address block.
import {
  AddressError,
  blockSize,
  networkAddress,
  parseCIDR,
  prefixForHosts,
  prefixToMask,
  rangeToCIDRs,
  usableHosts,
} from './ipv4.js';

/**
 * Plan subnets for each request ({ name, hosts }) inside `baseText` (a CIDR).
 * Largest requests go first, so every block lands on a boundary of its own size.
 * The 2^h - 2 rule is used for every subnet, as in most networking courses.
 */
export function planVLSM(baseText, requests) {
  const { address, prefix } = parseCIDR(baseText);
  const base = networkAddress(address, prefix);
  const warnings = [];
  if (base !== address) {
    warnings.push('Host bits were set in the base network, so the block was rounded down to its network address.');
  }
  if (!Array.isArray(requests) || requests.length === 0) {
    throw new AddressError('Add at least one subnet to plan');
  }
  const cleaned = requests.map((r, index) => {
    const hosts = Number(r.hosts);
    if (!Number.isInteger(hosts) || hosts < 1) {
      throw new AddressError(`"${r.name || `Subnet ${index + 1}`}" needs a whole number of hosts (at least 1)`);
    }
    return { name: String(r.name || '').trim() || `Subnet ${index + 1}`, hosts, index };
  });

  const ordered = [...cleaned].sort((a, b) => b.hosts - a.hosts || a.index - b.index);
  const baseSize = blockSize(prefix);
  const baseEnd = base + baseSize - 1;
  const needed = ordered.reduce((sum, r) => sum + blockSize(prefixForHosts(r.hosts)), 0);
  if (needed > baseSize) {
    throw new AddressError(
      `These subnets need ${needed.toLocaleString('en-US')} addresses, but /${prefix} has only ${baseSize.toLocaleString('en-US')}. Try a shorter prefix or fewer hosts.`,
    );
  }

  let cursor = base;
  const allocations = ordered.map((r) => {
    const p = prefixForHosts(r.hosts);
    const size = blockSize(p);
    const network = cursor;
    cursor += size;
    const usable = usableHosts(p, { rfc3021: false });
    return {
      name: r.name,
      requested: r.hosts,
      network,
      prefix: p,
      mask: prefixToMask(p),
      firstHost: network + 1,
      lastHost: network + size - 2,
      broadcast: network + size - 1,
      size,
      usable,
      spare: usable - r.hosts,
      order: r.index,
    };
  });

  const used = cursor - base;
  const free = cursor <= baseEnd ? rangeToCIDRs(cursor, baseEnd) : [];
  return {
    base,
    prefix,
    size: baseSize,
    allocations,
    used,
    freeAddresses: baseSize - used,
    freeBlocks: free,
    requestedHosts: cleaned.reduce((s, r) => s + r.hosts, 0),
    utilisation: used / baseSize,
    efficiency: cleaned.reduce((s, r) => s + r.hosts, 0) / used,
    warnings,
  };
}

/** Read planner rows from text like "Sales 50\nHR, 20". */
export function parseRequests(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*?)[\s,:;=]+(\d+)\s*(hosts?)?$/i) || line.match(/^(\d+)$/);
      if (!m) throw new AddressError(`Could not read "${line}". Use "name hosts", for example "Sales 50".`);
      return m.length === 2 ? { name: '', hosts: Number(m[1]) } : { name: m[1].trim(), hosts: Number(m[2]) };
    });
}
