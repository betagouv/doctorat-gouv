package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.enums.FrequenceNotification;
import fr.dinum.beta.gouv.doctorat.enums.RoleUtilisateur;
import fr.dinum.beta.gouv.doctorat.repository.DemandeMiseEnRelationRepository;
import fr.dinum.beta.gouv.doctorat.repository.MessageEchangeRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilCandidatRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;

@ExtendWith(MockitoExtension.class)
class NotificationRecapServiceTest {

    @Mock
    private UtilisateurRepository utilisateurRepository;
    @Mock
    private DemandeMiseEnRelationRepository demandeRepository;
    @Mock
    private MessageEchangeRepository messageRepository;
    @Mock
    private ProfilCandidatRepository profilCandidatRepository;
    @Mock
    private ProfilDirecteurTheseRepository profilDtRepository;
    @Mock
    private DirecteurTheseAuthorizationService authorizationService;
    @Mock
    private BrevoEmailService emailService;

    @Test
    void codirecteur_neRecoitPasDeRecapSurLesDemandesDuDirecteurPrincipal() throws Exception {
        Utilisateur codirecteur = new Utilisateur();
        codirecteur.setId("codir-1");
        codirecteur.setEmail("codir@exemple.fr");
        codirecteur.setRole(RoleUtilisateur.DIRECTEUR_THESE);

        when(utilisateurRepository.findByFrequenceNotificationAndActifTrue(FrequenceNotification.JOURNALIERE))
                .thenReturn(List.of(codirecteur));
        // Le codirecteur n'a aucun sujet autorisé : seuls ses sujets visibles contiennent le sujet.
        when(authorizationService.findSujetsRattaches("codir-1")).thenReturn(Map.of());

        NotificationRecapService service = new NotificationRecapService(
                utilisateurRepository, demandeRepository, messageRepository,
                profilCandidatRepository, profilDtRepository, authorizationService, emailService);

        assertEquals(0, service.envoyerRecap(FrequenceNotification.JOURNALIERE));

        verify(emailService, never()).sendTemplateEmail(anyString(), anyInt(), anyMap());
        verify(demandeRepository, never())
                .findByPropositionTheseIdInOrderByUpdatedAtDesc(org.mockito.ArgumentMatchers.anyList());
    }
}
