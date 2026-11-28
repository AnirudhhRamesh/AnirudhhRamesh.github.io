export const releaseMetadata = fetch('data/coverage/release-1k.json?v=nuke-floors').then(response => {
  if (!response.ok) throw new Error('Could not load CS-1K release metadata');
  return response.json();
});
