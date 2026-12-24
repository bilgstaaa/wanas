import { Send } from "lucide-react";
import styles from "./brand-mark.module.css";

type BrandMarkProps = {
  size: number;
};

export default function BrandMark({ size }: BrandMarkProps) {
  return (
    <span className={styles.glyph} aria-hidden="true">
      <span className={styles.icon} style={{ width: size, height: size }}>
        <Send size={size} strokeWidth={2.2} />
      </span>
    </span>
  );
}
