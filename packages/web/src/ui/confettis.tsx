/** Pluie de confettis (décor, masquée si l'on demande moins d'animations). Positions fixes : aucun tirage au hasard. */
import './confettis.css';

export function Confettis({ couleurs, nombre = 60 }: { couleurs: string[]; nombre?: number }) {
  return (
    <div class="confettis" aria-hidden="true">
      {Array.from({ length: nombre }, (_, i) => (
        <i key={i} style={{
          left: `${(i * 61.8) % 100}%`,
          background: couleurs[i % couleurs.length],
          animationDelay: `${((i * 37) % 30) / 10}s`,
          animationDuration: `${3.2 + ((i * 13) % 22) / 10}s`,
        }} />
      ))}
    </div>
  );
}
