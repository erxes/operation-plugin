/** A status or tag colour, using the host chart indicator's variable class. */
export const ColorMark = ({ color, className }: { color: string; className: string }) => {
  const cssVariables: Record<`--${string}`, string> = { '--item-color': color };

  return <span className={`bg-(--item-color) ${className}`} style={cssVariables} />;
};
