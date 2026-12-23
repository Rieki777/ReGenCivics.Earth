import {
  REGEN_SEASONS,
  REGEN_SEASON_ORDER,
  TURNING_POINTS,
  nextRegenSeason,
  type RegenSeasonKey,
} from "@shared/regenYear";
import { getCurrentSeason } from "@/lib/seasons";
import { SEASON_LOOK } from "@/lib/seasonLook";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SEASON_EMOJI: Record<RegenSeasonKey, string> = {
  winter: "❄️",
  spring: "🌱",
  summer: "☀️",
  fall: "🍂",
};

/**
 * Who tends each season most, led by its Season Organizer. Chips only; the
 * roles themselves live on /team.
 */
const SEASON_ROLES: Record<RegenSeasonKey, string[]> = {
  winter: ["The Lantern-Keeper (Facilitator)", "Game designers", "Builders"],
  spring: ["The Rainmaker (Facilitator)", "Storytellers", "Funders"],
  summer: ["The Barn-Raiser (Facilitator)", "Hosts", "Work crews"],
  fall: ["The Hearth-Keeper (Facilitator)", "Harvesters", "Healers"],
};

/**
 * The four cards read the ReGen Civics Year from shared/regenYear.ts. Until
 * 2026-09-24 they carried their own copy, which called the incubator Spring,
 * gave calendar months that disagreed with the Game, and pinned "current" to
 * Winter by hand.
 */
export default function SeasonalRhythmSection() {
  const current = getCurrentSeason();
  const seasons = REGEN_SEASON_ORDER.map((key) => {
    const s = REGEN_SEASONS[key];
    const next = nextRegenSeason(key);
    return {
      emoji: SEASON_EMOJI[key],
      name: s.title,
      color: SEASON_LOOK[key].color,
      // For small words in the season's colour: fall's own colour reads 3.3:1 here.
      text: SEASON_LOOK[key].text,
      months: `${s.pattern} pattern · ${MONTH[TURNING_POINTS[key].month - 1]} to ${MONTH[TURNING_POINTS[next].month - 1]}, loosely`,
      theme: s.headline,
      description: s.summary,
      roles: SEASON_ROLES[key],
      current: key === current,
    };
  });

  const festivalSteps = [
    {
      label: "Reflect",
      description: "Look back at the season. What grew? What composted? What surprised us?",
    },
    {
      label: "Co-Create",
      description: "Shape the priorities and direction for the next season together.",
    },
    {
      label: "Choose",
      description: "Commit to roles, quests, and projects for the coming cycle.",
    },
  ];

  const rhythmPoints = [
    "Seasons set the pace. Each season has a clear theme, and quests shift to match.",
    "Gratitude flows at the full moon. Recognition and appreciation happen on a lunar schedule.",
    "Harvest happens at the season's end. We gather the fruits, share the stories, name what worked.",
    "Composting follows harvest. What didn't serve gets released with care, making room for new growth.",
    "Natural time keeps us honest. No sprints. No quarterly targets. The land doesn't rush, and we follow its lead.",
  ];

  return (
    <section
      style={{
        background: "linear-gradient(180deg, #0d2818 0%, #1a472a 50%, #0d2818 100%)",
        color: "#e8e4de",
        padding: "5rem 1.5rem",
      }}
    >
      <div style={{ maxWidth: "64rem", margin: "0 auto" }}>
        {/* 1. Header */}
        <div style={{ textAlign: "center", marginBottom: "3rem" }}>
          <span
            style={{
              display: "inline-block",
              background: "linear-gradient(135deg, #d4a574, #ffd700)",
              color: "#1a1a1a",
              fontSize: "0.75rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              padding: "0.25rem 0.75rem",
              borderRadius: "9999px",
              marginBottom: "1rem",
            }}
          >
            How We Coordinate
          </span>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "2.25rem",
              fontWeight: 700,
              color: "#ffffff",
              margin: 0,
            }}
          >
            The Rhythm of the Infinite Game
          </h2>
        </div>

        {/* 2. Two Layers Intro */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "1.5rem",
            marginBottom: "3rem",
          }}
        >
          <div
            style={{
              background: "rgba(255,255,255,0.05)",
              borderRadius: "1rem",
              padding: "1.5rem",
              border: "1px solid rgba(125,216,125,0.15)",
            }}
          >
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "1.125rem",
                fontWeight: 600,
                color: "#7dd87d",
                margin: "0 0 0.5rem",
              }}
            >
              Macro: The Four Seasons
            </h3>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#e8e4de" }}>
              Design, Resource, Build, and Rest, loosely following winter, spring,
              summer, and fall. Roughly 91 days each, turning at the solstices and
              equinoxes.
            </p>
          </div>
          <div
            style={{
              background: "rgba(255,255,255,0.05)",
              borderRadius: "1rem",
              padding: "1.5rem",
              border: "1px solid rgba(125,216,125,0.15)",
            }}
          >
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "1.125rem",
                fontWeight: 600,
                color: "#7dd87d",
                margin: "0 0 0.5rem",
              }}
            >
              Micro: The Lunar Cycle
            </h3>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#e8e4de" }}>
              New moon to new moon, roughly 29.5 days, and the same everywhere on
              Earth: the one clock every land shares. Gratitude, reflection, and
              energy follow the moon.
            </p>
          </div>
        </div>

        {/* 3. Four Season Cards, two by two so they never wrap three and one */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 22rem), 1fr))",
            gap: "1.25rem",
            marginBottom: "3.5rem",
          }}
        >
          {seasons.map((s) => (
            <div
              key={s.name}
              style={{
                background: "rgba(255,255,255,0.04)",
                borderRadius: "1rem",
                padding: "1.5rem",
                border: `1px solid ${s.color}33`,
                position: "relative",
              }}
            >
              {s.current && (
                <span
                  style={{
                    position: "absolute",
                    top: "0.75rem",
                    right: "0.75rem",
                    background: s.color,
                    color: "#0d2818",
                    fontSize: "0.625rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    padding: "0.15rem 0.5rem",
                    borderRadius: "9999px",
                  }}
                >
                  Current Season
                </span>
              )}
              <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>{s.emoji}</div>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "1.25rem",
                  fontWeight: 700,
                  color: s.color,
                  margin: "0 0 0.125rem",
                }}
              >
                {s.name}
              </h3>
              <p
                style={{
                  fontSize: "0.8rem",
                  color: "#cbd5e1",
                  margin: "0 0 0.25rem",
                }}
              >
                {s.months}
              </p>
              <p
                style={{
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "#e8e4de",
                  margin: "0 0 0.5rem",
                }}
              >
                {s.theme}
              </p>
              <p style={{ fontSize: "0.875rem", lineHeight: 1.6, color: "#e8e4de", margin: "0 0 0.75rem" }}>
                {s.description}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem" }}>
                {s.roles.map((role) => (
                  <span
                    key={role}
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      background: `${s.color}1a`,
                      color: s.text,
                      padding: "0.15rem 0.5rem",
                      borderRadius: "9999px",
                      border: `1px solid ${s.color}33`,
                    }}
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* 4. Season Festival */}
        <div
          style={{
            textAlign: "center",
            marginBottom: "3.5rem",
            background: "rgba(255,255,255,0.03)",
            borderRadius: "1rem",
            padding: "2rem 1.5rem",
            border: "1px solid rgba(125,216,125,0.1)",
          }}
        >
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "#ffffff",
              margin: "0 0 0.5rem",
            }}
          >
            The Seasonal Festival
          </h3>
          <p
            style={{
              color: "#cbd5e1",
              fontSize: "0.875rem",
              margin: "0 0 2rem",
              maxWidth: "32rem",
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            At every solstice and equinox we hold a recap and passoff, online or in person,
            as one season hands to the next. The September one is the big Handoff Festival,
            where the outgoing cohort hands the wheel to the new one. Three movements:
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1.25rem",
              maxWidth: "48rem",
              margin: "0 auto 1.5rem",
            }}
          >
            {festivalSteps.map((step, i) => (
              <div key={step.label}>
                <div
                  style={{
                    width: "2.5rem",
                    height: "2.5rem",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #3d7a4a, #1a472a)",
                    // The ring keeps the step marker bright on the card now the fill is dark enough for white numbers.
                    border: "2px solid #7dd87d",
                    color: "#ffffff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "1rem",
                    marginBottom: "0.5rem",
                  }}
                >
                  {i + 1}
                </div>
                <h4
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "1.05rem",
                    fontWeight: 600,
                    color: "#7dd87d",
                    margin: "0 0 0.25rem",
                  }}
                >
                  {step.label}
                </h4>
                <p style={{ fontSize: "0.85rem", color: "#e8e4de", margin: 0, lineHeight: 1.5 }}>
                  {step.description}
                </p>
              </div>
            ))}
          </div>

          <p style={{ fontSize: "0.8rem", color: "#cbd5e1", margin: 0 }}>
            Festivals fall near the solstices and equinoxes. The exact date flexes to fit the
            community's energy.
          </p>
        </div>

        {/* 5. Lunar Pulse */}
        <div style={{ marginBottom: "3.5rem" }}>
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "#ffffff",
              textAlign: "center",
              margin: "0 0 1.5rem",
            }}
          >
            The Lunar Pulse
          </h3>

          {/* Moon phase gradient bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "linear-gradient(90deg, #1e293b 0%, #334155 25%, #e8e4de 50%, #334155 75%, #1e293b 100%)",
              borderRadius: "9999px",
              padding: "0.75rem 1.5rem",
              marginBottom: "1.5rem",
              maxWidth: "32rem",
              margin: "0 auto 1.5rem",
            }}
          >
            <span style={{ fontSize: "1.5rem" }}>🌑</span>
            <span style={{ fontSize: "1.5rem" }}>🌓</span>
            <span style={{ fontSize: "1.5rem" }}>🌕</span>
            <span style={{ fontSize: "1.5rem" }}>🌗</span>
            <span style={{ fontSize: "1.5rem" }}>🌑</span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "1.25rem",
            }}
          >
            <div
              style={{
                background: "rgba(255,255,255,0.05)",
                borderRadius: "1rem",
                padding: "1.5rem",
                border: "1px solid rgba(226,232,240,0.15)",
              }}
            >
              <div style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>🌕</div>
              <h4
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "1.05rem",
                  fontWeight: 600,
                  color: "#e8e4de",
                  margin: "0 0 0.375rem",
                }}
              >
                Full Moon Energy
              </h4>
              <p style={{ fontSize: "0.875rem", lineHeight: 1.6, color: "#e8e4de", margin: 0 }}>
                Peak visibility. Gratitude rounds happen here. Players recognize each other's
                contributions, and the community celebrates what's been built since the last full
                moon.
              </p>
            </div>
            <div
              style={{
                background: "rgba(255,255,255,0.05)",
                borderRadius: "1rem",
                padding: "1.5rem",
                border: "1px solid rgba(226,232,240,0.15)",
              }}
            >
              <div style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>🌑</div>
              <h4
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "1.05rem",
                  fontWeight: 600,
                  color: "#e8e4de",
                  margin: "0 0 0.375rem",
                }}
              >
                New Moon Energy
              </h4>
              <p style={{ fontSize: "0.875rem", lineHeight: 1.6, color: "#e8e4de", margin: 0 }}>
                Quiet beginnings. Intentions are set, new quests open, and the cycle resets. A
                good time to start something, plant a seed, or simply rest.
              </p>
            </div>
          </div>
        </div>

        {/* 6. How the Game Follows the Rhythm */}
        <div style={{ marginBottom: "3.5rem" }}>
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "#ffffff",
              margin: "0 0 1.25rem",
            }}
          >
            How the Game Follows the Rhythm
          </h3>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            {rhythmPoints.map((point, i) => (
              <li
                key={i}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "0.75rem",
                  fontSize: "0.925rem",
                  lineHeight: 1.6,
                  color: "#e8e4de",
                }}
              >
                <span
                  style={{
                    flexShrink: 0,
                    width: "0.5rem",
                    height: "0.5rem",
                    borderRadius: "50%",
                    background: "#7dd87d",
                    marginTop: "0.5rem",
                  }}
                />
                {point}
              </li>
            ))}
          </ul>
        </div>

        {/* 7. Philosophy Note */}
        <div
          style={{
            textAlign: "center",
            maxWidth: "40rem",
            margin: "0 auto",
            padding: "1.5rem",
            borderTop: "1px solid rgba(125,216,125,0.15)",
          }}
        >
          <p
            style={{
              fontStyle: "italic",
              fontSize: "0.95rem",
              lineHeight: 1.7,
              color: "#94a3b8",
              margin: 0,
            }}
          >
            We organize around biological cycles because we are biological beings. The seasons
            and the moon have coordinated life on this planet for billions of years. We are
            simply remembering how to listen.
          </p>
        </div>
      </div>
    </section>
  );
}

export { SeasonalRhythmSection };
