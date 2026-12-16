const maps = ['de_ancient', 'de_anubis', 'de_cache', 'de_dust2', 'de_inferno', 'de_mirage', 'de_nuke', 'de_overpass'];

export const defaultRelease = '10k';
export const manifestRelease = '25k';
export const releases = {
  tiny: {name: 'CounterStrike-Tiny', size: '20 GB', sizeDescription: "i've added a tiny subset to make it easier for researchers to mess around with the data :)", maps: ['de_dust2'], modalities: ['RGB', 'Stereo audio', 'Actions', 'States']},
  '0.1k': {name: 'CounterStrike-0.1K', maps, modalities: ['RGB', 'Masks', 'Cameras', 'Poses', 'Depth']},
  '1k': {name: 'CounterStrike-1K', maps, modalities: ['RGB', 'Masks', 'Cameras', 'Poses']},
  '10k': {name: 'CounterStrike-10K', maps: ['de_dust2'], modalities: ['RGB', 'Masks', 'Cameras']},
  [manifestRelease]: {name: 'CounterStrike-25K', maps, modalities: ['Manifest only']},
};
export const releaseOrder = ['0.1k', '1k', '10k'];

const metadata = new Map();

export function loadRelease(subset) {
  if (!metadata.has(subset)) {
    const version = subset === manifestRelease ? '?v=map-trajectories' : '';
    const pending = fetch(`data/coverage/release-${subset}.json${version}`).then(response => {
      if (!response.ok) throw new Error('Release metadata unavailable');
      return response.json();
    }).catch(error => {
      metadata.delete(subset);
      throw error;
    });
    metadata.set(subset, pending);
  }
  return metadata.get(subset);
}
