import { Star } from "lucide-react";

const stars = [1, 2, 3, 4, 5];
const starClass = (filled: boolean) => (filled ? "fill-amber-400 text-amber-500" : "fill-transparent text-slate-300");

/** Read-only stars of a submitted rating. */
export function RatingStars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} trên 5 sao`} className="inline-flex gap-0.5">
      {stars.map((value) => <Star key={value} aria-hidden="true" className={`size-4 ${starClass(value <= rating)}`} />)}
    </span>
  );
}

/** Star picker built on radio buttons, so arrow keys and screen readers work. */
export function RatingInput({ name, value, onChange, disabled }: {
  name: string;
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex">
      {stars.map((star) => (
        <label key={star} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-300 has-[:disabled]:cursor-not-allowed">
          <input type="radio" name={name} value={star} checked={value === star} disabled={disabled} onChange={() => onChange(star)} className="sr-only" />
          <span className="sr-only">{star} sao</span>
          <Star aria-hidden="true" className={`size-6 ${starClass(star <= value)}`} />
        </label>
      ))}
    </span>
  );
}
