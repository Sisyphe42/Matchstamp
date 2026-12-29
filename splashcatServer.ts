import { splashPath } from "./src/splashcatPath";

const query = `query MatchstampHistory($username: String!, $before: String, $gear: Boolean!) {
  userByUsername(username: $username) {
    id username
    battles(last: 10, before: $before) {
      totalCount pageInfo { hasPreviousPage startCursor }
      edges { node {
        id splatnetId dataType playedTime uploadedAt uploaderAgentName uploaderAgentVersion
        vsMode vsRule judgement knockout duration power
        vsStage { name { ...Label } }
        anarchyMode anarchyRank anarchySPlusNumber anarchyPointChange anarchyPoints
        splatfestMode splatfestCloutMultiplier splatfestCloutContribution
        teams {
          isMyTeam color score paintRatio tricolorRole festTeamName festStreakWinCount order
          players {
            isSelf name nameId species kills assists deaths specials paint disconnect noroshiTry order
            weapon { name { ...Label } sub { name { ...Label } } special { name { ...Label } } }
            headGear @include(if: $gear) { ...Equipment } clothingGear @include(if: $gear) { ...Equipment } shoesGear @include(if: $gear) { ...Equipment }
            nameplateBackground @include(if: $gear) { splatnetId }
            nameplateBadge1 @include(if: $gear) { splatnetId }
            nameplateBadge2 @include(if: $gear) { splatnetId }
            nameplateBadge3 @include(if: $gear) { splatnetId }
          }
        }
      } }
    }
  }
}
fragment Label on LocalizationString { stringZhCn stringEnUs stringJaJp }
fragment Equipment on PlayerGear {
  gear { name { ...Label } brand { name { ...Label } } }
  primaryAbility { name { ...Label } }
  secondaryAbilities { name { ...Label } }
}`;

export function splashRequest(path: string) {
  const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
  const username = params.get("username") ?? "";
  const before = params.get("before");
  const gear = params.get("gear") !== "0";
  try {
    if (splashPath(username, before, gear) !== path) return;
  } catch {
    return;
  }
  return JSON.stringify({ query, variables: { username, before, gear } });
}
