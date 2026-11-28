let config;

function configForSearch() {
  config ??= fetch('data/public-search.json?v=direct').then(response => {
    if (!response.ok) throw new Error('Public search is unavailable');
    return response.json();
  }).catch(error => {
    config = undefined;
    throw error;
  });
  return config;
}

export async function requestPublicSearch(path, options, parentSignal, timeout) {
  const settings = await configForSearch();
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(timeout)]);
  return fetch(new URL(path, settings.origin), {...options, signal});
}
