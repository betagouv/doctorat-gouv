package fr.dinum.beta.gouv.doctorat.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException;

/**
 * Ticket 235 : le corps de la bascule ne doit exposer qu'un seul champ
 * modifiable ; toute propriété supplémentaire (active, source, ...) est rejetée.
 */
class AccepteDemandesRequestTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void deserialiseLeChampAttendu() throws Exception {
        AccepteDemandesRequest request = mapper.readValue(
                "{\"accepteDemandes\":false}", AccepteDemandesRequest.class);

        assertEquals(Boolean.FALSE, request.getAccepteDemandes());
    }

    @Test
    void refuseUneProprieteInconnue() {
        assertThrows(UnrecognizedPropertyException.class, () -> mapper.readValue(
                "{\"accepteDemandes\":true,\"active\":false}", AccepteDemandesRequest.class));
    }

    @Test
    void annotationIgnoreInconnuDesactivee() {
        JsonIgnorePropertiesCheck check = new JsonIgnorePropertiesCheck();
        assertTrue(check.ignoreUnknownDesactive());
    }

    /** Vérifie explicitement l'annotation @JsonIgnoreProperties(ignoreUnknown = false). */
    private static class JsonIgnorePropertiesCheck {
        boolean ignoreUnknownDesactive() {
            var annotation = AccepteDemandesRequest.class.getAnnotation(
                    com.fasterxml.jackson.annotation.JsonIgnoreProperties.class);
            return annotation != null && !annotation.ignoreUnknown();
        }
    }
}
