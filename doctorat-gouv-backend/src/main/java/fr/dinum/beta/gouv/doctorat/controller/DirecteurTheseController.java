package fr.dinum.beta.gouv.doctorat.controller;

import java.io.InputStream;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

import fr.dinum.beta.gouv.doctorat.dto.ChangementMotDePasseRequest;
import fr.dinum.beta.gouv.doctorat.dto.AccepteDemandesRequest;
import fr.dinum.beta.gouv.doctorat.dto.AccepteDemandesResponse;
import fr.dinum.beta.gouv.doctorat.dto.DemandeDetailRequest;
import fr.dinum.beta.gouv.doctorat.dto.DemandeDtResponse;
import fr.dinum.beta.gouv.doctorat.dto.DemandeFichierRequest;
import fr.dinum.beta.gouv.doctorat.dto.MessageDto;
import fr.dinum.beta.gouv.doctorat.dto.MessageEnvoiRequest;
import fr.dinum.beta.gouv.doctorat.dto.MessageListeRequest;
import fr.dinum.beta.gouv.doctorat.dto.NotificationPreferenceRequest;
import fr.dinum.beta.gouv.doctorat.dto.NotificationPreferenceResponse;
import fr.dinum.beta.gouv.doctorat.dto.ProfilDtResponse;
import fr.dinum.beta.gouv.doctorat.dto.RefuserDemandeRequest;
import fr.dinum.beta.gouv.doctorat.dto.ProfilDtUpdateRequest;
import fr.dinum.beta.gouv.doctorat.dto.SujetDtResponse;
import fr.dinum.beta.gouv.doctorat.service.DirecteurTheseService;
import fr.dinum.beta.gouv.doctorat.service.EchangeService;
import fr.dinum.beta.gouv.doctorat.service.NotificationPreferenceService;
import fr.dinum.beta.gouv.doctorat.service.ProfilService;
import fr.dinum.beta.gouv.doctorat.service.storage.StoragePort;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/directeur-these")
public class DirecteurTheseController {

    private static final Logger log = LoggerFactory.getLogger(DirecteurTheseController.class);

    private final DirecteurTheseService directeurTheseService;
    private final EchangeService echangeService;
    private final NotificationPreferenceService notificationPreferenceService;
    private final StoragePort storage;
    private final ProfilService profilService;

    public DirecteurTheseController(DirecteurTheseService directeurTheseService,
                                    EchangeService echangeService,
                                    NotificationPreferenceService notificationPreferenceService,
                                    StoragePort storage,
                                    ProfilService profilService) {
        this.directeurTheseService = directeurTheseService;
        this.echangeService = echangeService;
        this.notificationPreferenceService = notificationPreferenceService;
        this.storage = storage;
        this.profilService = profilService;
    }

    @GetMapping("/profil")
    public ResponseEntity<ProfilDtResponse> getProfil() {
        String userId = getCurrentUserId();
        log.info("Consultation du profil directeur de thèse pour l'utilisateur {}", userId);
        return directeurTheseService.getProfil(userId)
            .map(ResponseEntity::ok)
            .orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/profil")
    public ResponseEntity<ProfilDtResponse> updateProfil(@Valid @RequestBody ProfilDtUpdateRequest request) {
        String userId = getCurrentUserId();
        log.info("Mise à jour du profil directeur de thèse pour l'utilisateur {}", userId);
        ProfilDtResponse response = directeurTheseService.updateProfil(userId, request);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/competences")
    public ResponseEntity<ProfilDtResponse> addCompetence(@RequestBody Map<String, String> body) {
        String userId = getCurrentUserId();
        String competence = body.get("competence");
        if (competence == null || competence.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        log.info("Ajout axe de recherche '{}' pour le directeur de thèse {}", competence, userId);
        ProfilDtResponse response = directeurTheseService.addCompetence(userId, competence.trim());
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/competences")
    public ResponseEntity<ProfilDtResponse> removeCompetence(@RequestBody Map<String, String> body) {
        String userId = getCurrentUserId();
        String competence = body.get("competence");
        if (competence == null || competence.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        log.info("Suppression axe de recherche '{}' pour le directeur de thèse {}", competence, userId);
        ProfilDtResponse response = directeurTheseService.removeCompetence(userId, competence.trim());
        return ResponseEntity.ok(response);
    }

    @GetMapping("/sujets")
    public ResponseEntity<List<SujetDtResponse>> getSujets() {
        String userId = getCurrentUserId();
        log.info("Consultation des sujets du directeur de thèse {}", userId);
        return ResponseEntity.ok(directeurTheseService.getSujets(userId));
    }

    @GetMapping("/offres")
    public ResponseEntity<List<SujetDtResponse>> getOffres() {
        String userId = getCurrentUserId();
        log.info("Consultation des offres d'accompagnement du directeur de thèse {}", userId);
        return ResponseEntity.ok(directeurTheseService.getOffres(userId));
    }

    /**
     * Ferme ou rouvre les demandes de mise en relation sur un sujet / une offre
     * du directeur de thèse (ticket 235). Corps : { "accepteDemandes": true|false }.
     * 404 si le sujet n'appartient pas au directeur connecté (codirection incluse).
     */
    @PutMapping("/sujets/{id}/demandes-mise-en-relation")
    public ResponseEntity<SujetDtResponse> setAccepteDemandes(
            @PathVariable("id") Long id,
            @Valid @RequestBody AccepteDemandesRequest request) {
        String userId = getCurrentUserId();
        log.info("{} des demandes de mise en relation pour le sujet {} (directeur {})",
            request.getAccepteDemandes() ? "Ouverture" : "Fermeture", id, userId);
        try {
            return ResponseEntity.ok(
                directeurTheseService.setAccepteDemandes(userId, id, request.getAccepteDemandes()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    /**
     * Droits du directeur connecté sur un sujet / une offre (ticket 235) :
     * affiche-t-on la bascule sur la page détail publique ? 404 si non propriétaire.
     */
    @GetMapping("/sujets/{id}/demandes-mise-en-relation")
    public ResponseEntity<AccepteDemandesResponse> getAccepteDemandes(@PathVariable("id") Long id) {
        String userId = getCurrentUserId();
        try {
            return ResponseEntity.ok(directeurTheseService.getAccepteDemandes(userId, id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @GetMapping("/mises-en-relation")
    public ResponseEntity<List<DemandeDtResponse>> getDemandes() {
        String userId = getCurrentUserId();
        log.info("Consultation des demandes de mise en relation du directeur de thèse {}", userId);
        return ResponseEntity.ok(directeurTheseService.getDemandes(userId));
    }

    @PostMapping("/mises-en-relation/detail")
    public ResponseEntity<DemandeDtResponse> getDemandeDetail(@Valid @RequestBody DemandeDetailRequest request) {
        String userId = getCurrentUserId();
        log.info("Consultation du détail de la demande {} pour le directeur de thèse {}", request.getId(), userId);
        try {
            return ResponseEntity.ok(directeurTheseService.getDemandeDetail(userId, request.getId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/mises-en-relation/fichier")
    public ResponseEntity<Resource> getCandidatFichier(@Valid @RequestBody DemandeFichierRequest request) {
        String userId = getCurrentUserId();
        try {
            String key = directeurTheseService.getCandidatFichier(
                userId, request.getDemandeId(), request.getType(), request.getIndex());
            String filename = directeurTheseService.displayFilename(key);
            InputStream content = storage.open(key);
            Resource resource = new InputStreamResource(content);
            return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                    "inline; filename=\"" + filename.replace("\"", "") + "\"")
                .contentLength(storage.size(key))
                .body(resource);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        } catch (Exception e) {
            log.error("Erreur lors de la lecture du fichier de la demande {}", request.getDemandeId(), e);
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping("/mises-en-relation/accepter")
    public ResponseEntity<DemandeDtResponse> accepterDemande(@Valid @RequestBody DemandeDetailRequest request) {
        String userId = getCurrentUserId();
        log.info("Acceptation de la demande {} par le directeur de thèse {}", request.getId(), userId);
        try {
            return ResponseEntity.ok(directeurTheseService.accepterDemande(userId, request.getId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/mises-en-relation/refuser")
    public ResponseEntity<DemandeDtResponse> refuserDemande(@Valid @RequestBody RefuserDemandeRequest request) {
        String userId = getCurrentUserId();
        log.info("Refus de la demande {} par le directeur de thèse {}", request.getId(), userId);
        try {
            return ResponseEntity.ok(directeurTheseService.refuserDemande(userId, request.getId(), request.getExplication()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/mises-en-relation/reinitialiser")
    public ResponseEntity<DemandeDtResponse> reinitialiserDemande(@Valid @RequestBody DemandeDetailRequest request) {
        String userId = getCurrentUserId();
        log.info("Réinitialisation de la demande {} par le directeur de thèse {}", request.getId(), userId);
        try {
            return ResponseEntity.ok(directeurTheseService.reinitialiserDemande(userId, request.getId()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/mises-en-relation/{id}/archiver")
    public ResponseEntity<DemandeDtResponse> archiverDemande(@PathVariable("id") long id) {
        String userId = getCurrentUserId();
        log.info("Archivage demande {} pour directeur {}", id, userId);
        try {
            return ResponseEntity.ok(directeurTheseService.archiverDemande(userId, id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        }
    }

    @PostMapping("/mises-en-relation/{id}/desarchiver")
    public ResponseEntity<DemandeDtResponse> desarchiverDemande(@PathVariable("id") long id) {
        String userId = getCurrentUserId();
        log.info("Désarchivage demande {} pour directeur {}", id, userId);
        try {
            return ResponseEntity.ok(directeurTheseService.desarchiverDemande(userId, id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        }
    }

    @PostMapping("/mises-en-relation/messages")
    public ResponseEntity<List<MessageDto>> listerMessages(@Valid @RequestBody MessageListeRequest request) {
        String userId = getCurrentUserId();
        try {
            return ResponseEntity.ok(echangeService.lister(userId, request.getDemandeId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/mises-en-relation/messages/envoyer")
    public ResponseEntity<MessageDto> envoyerMessage(@Valid @RequestBody MessageEnvoiRequest request) {
        String userId = getCurrentUserId();
        log.info("Envoi d'un message sur la demande {} par le directeur de thèse {}", request.getDemandeId(), userId);
        try {
            return ResponseEntity.ok(echangeService.envoyer(userId, request.getDemandeId(), request.getContenu()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PutMapping("/mot-de-passe")
    public ResponseEntity<?> changerMotDePasse(@Valid @RequestBody ChangementMotDePasseRequest request) {
        String userId = getCurrentUserId();
        log.info("Changement de mot de passe pour le directeur de thèse {}", userId);
        try {
            directeurTheseService.changerMotDePasse(userId, request);
            return ResponseEntity.ok().build();
        } catch (IllegalArgumentException e) {
            // Mot de passe incorrect, non correspondent ou compte PRC : refus métier, pas un incident.
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @PutMapping("/fichiers/photo")
    public ResponseEntity<?> remplacerPhoto(@RequestParam("photo") MultipartFile photo) {
        String userId = getCurrentUserId();
        log.info("Remplacement de la photo de profil pour le directeur de thèse {}", userId);
        try {
            return ResponseEntity.ok(profilService.remplacerPhoto(userId, photo));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            log.error("Erreur lors du remplacement de la photo du DT {}", userId, e);
            return ResponseEntity.internalServerError().build();
        }
    }

    @DeleteMapping("/fichiers/photo")
    public ResponseEntity<?> supprimerPhoto() {
        String userId = getCurrentUserId();
        log.info("Suppression de la photo de profil pour le directeur de thèse {}", userId);
        try {
            return ResponseEntity.ok(profilService.supprimerPhoto(userId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            log.error("Erreur lors de la suppression de la photo du DT {}", userId, e);
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/notifications")
    public ResponseEntity<NotificationPreferenceResponse> getNotifications() {
        String userId = getCurrentUserId();
        log.info("Consultation préférence notifications pour le directeur de thèse {}", userId);
        try {
            return ResponseEntity.ok(notificationPreferenceService.getPreference(userId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PutMapping("/notifications")
    public ResponseEntity<NotificationPreferenceResponse> updateNotifications(
            @Valid @RequestBody NotificationPreferenceRequest request) {
        String userId = getCurrentUserId();
        log.info("Mise à jour préférence notifications pour le directeur de thèse {}", userId);
        try {
            return ResponseEntity.ok(notificationPreferenceService.updatePreference(userId, request));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    private String getCurrentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth.getName();
    }
}
