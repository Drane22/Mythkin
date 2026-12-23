import { stream } from '../v5/rng';
import type { Genome, Temperament } from '../v5/types';

const habits: Record<Temperament,string[]> = {
  playful: ['races its own shadow','trades jokes with the fireflies','teaches frogs to whistle','sets little traps for moonbeams'],
  jittery: ['counts every footstep','checks under every stone','shivers at the sound of its own sneeze','listens for the tiniest wingbeat'],
  lazy: ['sleeps through thunder','takes a nap between every wish','waits for breakfast to wander past','borrows a cloud for a pillow'],
  curious: ['follows the sound of distant bells','takes apart abandoned nests','asks the river where it goes','collects lost echoes'],
  grumpy: ['argues with the wind','chases away noisy crickets','refuses to share its favorite rock','glares at its own reflection'],
};

export function lore(g: Genome) {
  const rng = stream(g.seed, 'field-note');
  const when = rng.pick(['At dusk','Before sunrise','When the stars come out','On quiet nights','After the rain','At midnight']);
  const gift = rng.pick(['a silver button','a warm pebble','a ripe berry','a fallen star','a blue feather','a tiny bell','a pinecone','a drop of honey']);
  const reward = rng.pick(['the way home','a secret path','a song in a shell','the name of a star','a pocket of sunlight','a dream worth keeping']);
  return when + ', it ' + rng.pick(habits[g.temperament]) + '. Offer ' + gift + ' and it will give you ' + reward + '.';
}
