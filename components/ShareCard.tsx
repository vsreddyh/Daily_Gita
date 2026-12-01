import { Text, View } from "react-native";
import {
  definitionFor,
  shlokaFor,
  type Language,
  type Verse,
} from "./SQLite";

/** First sentence of the English definition, as a headline takeaway. */
export function takeawayFor(verse: Verse): string {
  const def = definitionFor(verse, "en").replace(/\s+/g, " ").trim();
  const first = def.split(/(?<=[.!?])\s/)[0] ?? def;
  return first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
}

const INK = "#0A1830";
const CARD = "#0E2140";
const GOLD = "#D4B60A";
const CREAM = "#F4EDD8";
const DIM = "#B9C4D6";

/**
 * Gold-on-ink share image. Rendered off-screen inside a ViewShot and
 * captured to a PNG for the system share sheet.
 */
export function ShareCard({ verse, language }: { verse: Verse; language: Language }): React.JSX.Element {
  return (
    <View style={{ width: 340, backgroundColor: INK, padding: 28 }}>
      <View
        style={{
          backgroundColor: CARD,
          borderColor: GOLD,
          borderWidth: 1.5,
          borderRadius: 20,
          padding: 24,
        }}
      >
        <Text
          style={{
            color: GOLD,
            fontSize: 12,
            letterSpacing: 3,
            textTransform: "uppercase",
            marginBottom: 12,
          }}
        >
          Daily Gita · Chapter {verse.chapter} · Verse {verse.verse}
        </Text>
        <Text
          style={{
            color: CREAM,
            fontSize: 24,
            lineHeight: 32,
            fontWeight: "400",
            marginBottom: 16,
          }}
        >
          {takeawayFor(verse)}
        </Text>
        <Text
          style={{
            color: CREAM,
            fontSize: 17,
            lineHeight: 28,
            textAlign: "center",
            marginBottom: 12,
          }}
        >
          {shlokaFor(verse, language).replace(/\s+/g, " ").trim()}
        </Text>
        <Text
          style={{
            color: DIM,
            fontSize: 14,
            lineHeight: 22,
          }}
        >
          {definitionFor(verse, language).replace(/\s+/g, " ").trim()}
        </Text>
      </View>
    </View>
  );
}
