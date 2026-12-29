package com.project.product_service.repository;

import com.project.product_service.model.Product;
import java.text.Normalizer;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.BiPredicate;
import java.util.regex.Pattern;

/** The words of the products on sale, for suggestions and for typing mistakes. Never changes. */
final class SearchWords {
  private static final Pattern NOT_IN_A_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
  private static final Pattern ONLY_LETTERS = Pattern.compile("\\p{L}+");
  private static final Pattern ACCENTS = Pattern.compile("\\p{M}+");

  private record Name(String id, String text, List<String> words, int reviews) {}

  private final List<Name> names;

  /** Every word of the names and descriptions, with how often it is used. */
  private final Map<String, Integer> uses = new HashMap<>();

  SearchWords(Collection<Product> products) {
    names =
        products.stream()
            .map(
                product -> {
                  List<String> words = split(product.getName());
                  words.forEach(word -> uses.merge(word, 1, Integer::sum));
                  split(product.getDescription()).forEach(w -> uses.merge(w, 1, Integer::sum));
                  return new Name(
                      product.getId(), String.join(" ", words), words, product.getRatingCount());
                })
            .toList();
  }

  boolean has(String word) {
    return uses.containsKey(plain(word));
  }

  /** The word that was probably meant, or nothing when no word is close enough. */
  Optional<String> closest(String typed) {
    String word = plain(typed);
    int allowed = mistakesAllowedIn(word);
    if (allowed == 0) return Optional.empty();
    record Candidate(String word, int mistakes, int uses) {}
    return uses.entrySet().stream()
        .filter(use -> use.getKey().charAt(0) == word.charAt(0))
        .filter(use -> Math.abs(use.getKey().length() - word.length()) <= allowed)
        .map(
            use -> new Candidate(use.getKey(), mistakes(word, use.getKey(), false), use.getValue()))
        .filter(candidate -> candidate.mistakes() <= allowed)
        .min(
            Comparator.comparingInt(Candidate::mistakes)
                .thenComparing(Candidate::uses, Comparator.reverseOrder())
                .thenComparing(Candidate::word))
        .map(Candidate::word);
  }

  /** Ids of the products whose name has a word for each typed beginning. */
  List<String> suggest(String typed, int most) {
    List<String> beginnings = split(typed);
    if (beginnings.isEmpty()) return List.of();
    List<String> exact = suggest(beginnings, most, (word, start) -> word.startsWith(start));
    return exact.isEmpty() ? suggest(beginnings, most, SearchWords::almostStartsWith) : exact;
  }

  private List<String> suggest(
      List<String> beginnings, int most, BiPredicate<String, String> matches) {
    String typed = String.join(" ", beginnings);
    return names.stream()
        .filter(
            name ->
                beginnings.stream()
                    .allMatch(start -> name.words().stream().anyMatch(w -> matches.test(w, start))))
        .sorted(
            Comparator.comparing((Name name) -> !name.text().startsWith(typed))
                .thenComparing(Name::reviews, Comparator.reverseOrder())
                .thenComparing(Name::text))
        .limit(most)
        .map(Name::id)
        .toList();
  }

  private static boolean almostStartsWith(String word, String start) {
    if (word.startsWith(start)) return true;
    int allowed = mistakesAllowedIn(start);
    return allowed > 0
        && word.charAt(0) == start.charAt(0)
        && mistakes(start, word, true) <= allowed;
  }

  /** Short words and numbers have too many neighbours: "mug" is not "rug", and 55 is not 65. */
  private static int mistakesAllowedIn(String word) {
    if (word.length() < 4 || !ONLY_LETTERS.matcher(word).matches()) return 0;
    return word.length() < 8 ? 1 : 2;
  }

  /**
   * How many letters are wrong, missing, too many or swapped with their neighbour.
   *
   * @param beginning compare with the best fitting beginning of the word, not with all of it
   */
  private static int mistakes(String typed, String word, boolean beginning) {
    int[][] cost = new int[typed.length() + 1][word.length() + 1];
    for (int i = 0; i <= typed.length(); i++) cost[i][0] = i;
    for (int j = 0; j <= word.length(); j++) cost[0][j] = j;
    for (int i = 1; i <= typed.length(); i++) {
      for (int j = 1; j <= word.length(); j++) {
        int wrong = typed.charAt(i - 1) == word.charAt(j - 1) ? 0 : 1;
        cost[i][j] =
            Math.min(cost[i - 1][j - 1] + wrong, Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1));
        if (i > 1
            && j > 1
            && typed.charAt(i - 1) == word.charAt(j - 2)
            && typed.charAt(i - 2) == word.charAt(j - 1)) {
          cost[i][j] = Math.min(cost[i][j], cost[i - 2][j - 2] + 1);
        }
      }
    }
    int[] last = cost[typed.length()];
    return beginning ? java.util.Arrays.stream(last).min().orElseThrow() : last[word.length()];
  }

  private static List<String> split(String text) {
    if (text == null) return List.of();
    return NOT_IN_A_WORD.splitAsStream(plain(text)).filter(word -> !word.isEmpty()).toList();
  }

  /** MongoDB ignores capitals and accents too. */
  private static String plain(String text) {
    return ACCENTS
        .matcher(Normalizer.normalize(text, Normalizer.Form.NFD))
        .replaceAll("")
        .toLowerCase(Locale.ROOT);
  }
}
