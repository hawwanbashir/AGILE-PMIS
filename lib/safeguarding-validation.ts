const transitions: Record<string, readonly string[]> = {
  RECEIVED: ["TRIAGED"],
  TRIAGED: ["ACTION_IN_PROGRESS", "REFERRED", "RESOLVED"],
  ACTION_IN_PROGRESS: ["REFERRED", "RESOLVED"],
  REFERRED: ["ACTION_IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["CLOSED"],
  CLOSED: [],
};

export function canTransitionSafeguardingCase(current: string, next: string): boolean {
  return transitions[current]?.includes(next) ?? false;
}
