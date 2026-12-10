package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.repository.PropositionTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;

/**
 * Vérifie la séparation entre sujets autorisés (directeur principal) et sujets
 * simplement visibles en lecture seule (directeur principal ou codirecteur).
 */
@ExtendWith(MockitoExtension.class)
class DirecteurTheseAuthorizationServiceTest {

    private static final String EMAIL = "marie.curie@exemple.fr";

    @Mock
    private UtilisateurRepository utilisateurRepository;
    @Mock
    private PropositionTheseRepository propositionTheseRepository;

    private DirecteurTheseAuthorizationService service;

    @BeforeEach
    void setUp() {
        service = new DirecteurTheseAuthorizationService(utilisateurRepository, propositionTheseRepository);

        Utilisateur utilisateur = new Utilisateur();
        utilisateur.setId("dt-1");
        utilisateur.setEmail(EMAIL);
        lenient().when(utilisateurRepository.findById("dt-1")).thenReturn(Optional.of(utilisateur));
    }

    private static PropositionThese sujet(long id) {
        PropositionThese p = new PropositionThese();
        p.setId(id);
        return p;
    }

    @Test
    void codirecteur_sujetVisibleMaisPasAutorise() {
        PropositionThese p = sujet(1L);
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of());
        when(propositionTheseRepository.findByDirectionOuCodirectionEmail(EMAIL)).thenReturn(List.of(p));

        Map<Long, PropositionThese> autorises = service.findSujetsRattaches("dt-1");
        Map<Long, PropositionThese> visibles = service.findSujetsVisibles("dt-1");

        assertTrue(autorises.isEmpty());
        assertEquals(List.of(p), List.copyOf(visibles.values()));
    }

    @Test
    void directeurPrincipal_sujetAutoriseEtVisible() {
        PropositionThese p = sujet(2L);
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of(p));
        when(propositionTheseRepository.findByDirectionOuCodirectionEmail(EMAIL)).thenReturn(List.of(p));

        assertTrue(service.findSujetsRattaches("dt-1").containsKey(2L));
        assertTrue(service.findSujetsVisibles("dt-1").containsKey(2L));
    }

    @Test
    void orcidNeDonneAucunAccesSansCorrespondanceEmail() {
        // L'ORCID du profil n'est jamais utilisé comme clé de rattachement.
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of());

        assertTrue(service.findSujetsRattaches("dt-1").isEmpty());
    }

    @Test
    void utilisateurInconnu_aucunAcces() {
        assertTrue(service.findSujetsRattaches("inconnu").isEmpty());
        assertTrue(service.findSujetsVisibles("inconnu").isEmpty());
    }
}
