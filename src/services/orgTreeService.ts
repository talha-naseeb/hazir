import { DirectoryEmployee } from '../types/zenhr';

export interface OrgTreeNode {
  emp: DirectoryEmployee;
  children: OrgTreeNode[];
}

/**
 * Build the reporting-line forest from a flat directory.
 * Roots = no manager, manager outside the workspace directory, or
 * unreachable through a manager cycle (cycle members surface as roots
 * instead of vanishing). Children sort managers-first, then by name.
 */
export function buildOrgTree(employees: DirectoryEmployee[]): OrgTreeNode[] {
  const byId = new Map<string, OrgTreeNode>();
  employees.forEach((emp) => byId.set(emp.id, { emp, children: [] }));
  const roots: OrgTreeNode[] = [];
  byId.forEach((node) => {
    const managerId = node.emp.managerId;
    const manager = managerId ? byId.get(managerId) : undefined;
    if (manager && manager !== node) {
      manager.children.push(node);
    } else {
      roots.push(node);
    }
  });
  const sorted = new Set<string>();
  const sortNodes = (nodes: OrgTreeNode[]) => {
    nodes.sort((a, b) =>
      b.children.length - a.children.length || a.emp.name.localeCompare(b.emp.name));
    nodes.forEach((n) => {
      if (sorted.has(n.emp.id)) return;
      sorted.add(n.emp.id);
      sortNodes(n.children);
    });
  };
  sortNodes(roots);
  // Cycle guard: anyone unreachable from a root (manager cycle) becomes a root.
  const seen = new Set<string>();
  const mark = (n: OrgTreeNode) => {
    if (seen.has(n.emp.id)) return;
    seen.add(n.emp.id);
    n.children.forEach(mark);
  };
  roots.forEach(mark);
  byId.forEach((node) => {
    if (!seen.has(node.emp.id)) {
      roots.push(node);
      mark(node);
    }
  });
  // Prune cycle back-edges so layout recursion always terminates and
  // every person appears exactly once.
  const placed = new Set<string>();
  const prune = (node: OrgTreeNode) => {
    placed.add(node.emp.id);
    node.children = node.children.filter((c) => !placed.has(c.emp.id));
    node.children.forEach(prune);
  };
  roots.forEach(prune);
  return roots;
}

