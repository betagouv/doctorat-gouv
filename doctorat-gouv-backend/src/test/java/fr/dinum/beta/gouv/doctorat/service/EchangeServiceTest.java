package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import fr.dinum.beta.gouv.doctorat.entity.DemandeMiseEnRelation;
import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.enums.StatutDemandeMiseEnRelation;
import fr.dinum.beta.gouv.doctorat.repository.DemandeMiseEnRelationRepository;
import fr.dinum.beta.gouv.doctorat.repository.MessageEchangeRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;

@ExtendWith(MockitoExtension.class)
class EchangeServiceTest {

    @Mock
    private DemandeMiseEnRelationRepository demandeRepository;
    @Mock
    private MessageEchangeRepository messageRepository;
    @Mock
    private UtilisateurRepository utilisateurRepository;
    @Mock
    private DirecteurTheseAuthorizationService authorizationService;

    @InjectMocks
    private EchangeService service;

    @BeforeEach
    void setUp() {
        DemandeMiseEnRelation demande = new DemandeMiseEnRelation();
        demande.setId(1L);
        demande.setCandidatId("candidat-1");
        demande.setPropositionTheseId(7L);
        demande.setStatut(StatutDemandeMiseEnRelation.ACCEPTEE);
        demande.setArchivee(false);
        when(demandeRepository.findById(1L)).thenReturn(Optional.of(demande));
    }

    @Test
    void codirecteur_nePeutNiLireNiEcrireDansLaConversation() {
        // Le codirecteur n'a aucun sujet autorisé (ses sujets visibles ne comptent pas).
        when(authorizationService.findSujetsRattaches("codirecteur")).thenReturn(Map.of());

        assertThrows(IllegalArgumentException.class, () -> service.lister("codirecteur", 1L));
        assertThrows(IllegalArgumentException.class, () -> service.envoyer("codirecteur", 1L, "bonjour"));

        verify(messageRepository, never()).findByDemandeIdOrderByCreatedAtAsc(anyLong());
        verify(messageRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void directeurPrincipal_peutLireLaConversation() {
        PropositionThese sujet = new PropositionThese();
        sujet.setId(7L);
        when(authorizationService.findSujetsRattaches("directeur")).thenReturn(Map.of(7L, sujet));
        when(messageRepository.findByDemandeIdOrderByCreatedAtAsc(1L)).thenReturn(List.of());

        assertTrue(service.lister("directeur", 1L).isEmpty());
    }
}
