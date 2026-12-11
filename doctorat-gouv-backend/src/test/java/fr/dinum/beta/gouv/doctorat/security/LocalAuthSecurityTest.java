package fr.dinum.beta.gouv.doctorat.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Vérifie que l'ancien mode mot de passe est fermé par défaut au niveau HTTP.
 * Les appels sont refusés avant même d'atteindre les contrôleurs.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "app.auth.mot-de-passe-active=false",
        "app.frontend.base-url=http://localhost:4200"
    })
class LocalAuthSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void inscriptionSansMotDePasseEstRefusee() throws Exception {
        mockMvc.perform(post("/api/inscription")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void inscriptionCompleteeSansMotDePasseEstRefusee() throws Exception {
        mockMvc.perform(post("/api/inscription/complet"))
            .andExpect(status().isForbidden());
    }

    @Test
    void connexionParMotDePasseEstRefusee() throws Exception {
        mockMvc.perform(post("/api/connexion")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void activationDeCompteEstRefusee() throws Exception {
        mockMvc.perform(get("/api/activation").param("token", "un-token"))
            .andExpect(status().isForbidden());
    }

    @Test
    void changementMotDePasseCandidatEstRefuse() throws Exception {
        mockMvc.perform(put("/api/candidat/mot-de-passe"))
            .andExpect(status().isForbidden());
    }

    @Test
    void changementMotDePasseDirecteurEstRefuse() throws Exception {
        mockMvc.perform(put("/api/directeur-these/mot-de-passe"))
            .andExpect(status().isForbidden());
    }
}
