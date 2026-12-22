let seq = 0;

/**
 * Et nyt navn til hver live-forbindelse. Med samme navn får man den gamle igen, også selv om
 * den er ved at lukke. Åbnede man en samtale lige efter at have lukket den, kom der derfor
 * ingen nye beskeder ind.
 */
export function uniqueChannelName(name) {
  seq += 1;
  return `${name}:${seq}`;
}
