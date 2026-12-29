package com.project.product_service.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.product_service.model.Product;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class SearchWordsTest {
  private final SearchWords words =
      new SearchWords(
          List.of(
              product("lamp", "Brass Desk Lamp", "Warm light for your desk", 1),
              product("floor", "Lamp for the floor", "Tall", 0),
              product("phones", "Wireless Headphones", "Cancels noise", 9),
              product("shades", "Paper Lampshade", "For a softer light", 4),
              product("cafe", "Café Mug", null, 0)));

  @ParameterizedTest
  @CsvSource({
    "lmap,lamp", // two letters changed places
    "LAMPP,lamp",
    "headfones,headphones",
    "hedphone,headphones",
    "wirless,wireless",
    "noize,noise", // from a description
    "lihgt,light",
    "cafee,cafe"
  })
  void findsTheWordThatWasMeant(String typed, String meant) {
    assertThat(words.closest(typed)).contains(meant);
  }

  @ParameterizedTest
  @CsvSource({"table", "cable", "xyz", "mup", "1amp", "2024", "keyboard"})
  void doesNotGuessWhenNothingIsClose(String typed) {
    assertThat(words.closest(typed)).isEmpty();
  }

  @Test
  void suggestsNamesWithEveryTypedBeginning() {
    // Names that start with it come first, then the ones with more reviews.
    assertThat(words.suggest("lam", 5)).containsExactly("floor", "shades", "lamp");
    assertThat(words.suggest("de la", 5)).containsExactly("lamp");
    assertThat(words.suggest("CAF", 5)).containsExactly("cafe");
    assertThat(words.suggest("lam", 1)).containsExactly("floor");
    assertThat(words.suggest(" lam", 1)).containsExactly("floor");
    assertThat(words.suggest("warm", 5)).isEmpty(); // only in a description
    assertThat(words.suggest(" -", 5)).isEmpty();
  }

  @Test
  void suggestsInSpiteOfATypingMistake() {
    assertThat(words.suggest("hedph", 5)).containsExactly("phones");
    assertThat(words.suggest("brass lmap", 5)).containsExactly("lamp");
    assertThat(words.suggest("lma", 5)).as("too short to guess").isEmpty();
  }

  private static Product product(String id, String name, String description, int reviews) {
    Product product = new Product();
    product.setId(id);
    product.setName(name);
    product.setDescription(description);
    product.setRatingCount(reviews);
    return product;
  }
}
