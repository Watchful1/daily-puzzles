type MarkedProps = {
  text: string;
  /** Classes for the bold words, such as the colour of a tone. */
  className?: string;
};

/** Words with the ones between `**` marks bold. */
export const Marked = ({ text, className = '' }: MarkedProps) =>
  text.split('**').map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className={`font-bold ${className}`}>
        {part}
      </strong>
    ) : (
      part
    )
  );
