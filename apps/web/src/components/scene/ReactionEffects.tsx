import { Html } from '@react-three/drei';
import { REACTION_EMOJI } from '../../config/officeTheme';
import { useOfficeStore } from '../../stores/officeStore';

export function ReactionEffects() {
  const reactions = useOfficeStore((s) => s.reactions);

  return (
    <group>
      {reactions.map((r) => (
        <Html
          key={r.id}
          position={[r.position.x, (r.position.y || 0) + 4.8, r.position.z]}
          center
          distanceFactor={20}
          zIndexRange={[30, 0]}
        >
          <div className="animate-reaction-float pointer-events-none text-3xl drop-shadow-md">
            {REACTION_EMOJI[r.reactionType] || '✨'}
          </div>
        </Html>
      ))}
    </group>
  );
}
