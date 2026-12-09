package fr.dinum.beta.gouv.doctorat.controller;

import java.util.List;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import fr.dinum.beta.gouv.doctorat.dto.DemandeCandidatDetailResponse;
import fr.dinum.beta.gouv.doctorat.dto.DemandeMiseEnRelationRequest;
import fr.dinum.beta.gouv.doctorat.dto.DemandeMiseEnRelationResponse;
import fr.dinum.beta.gouv.doctorat.dto.DesistementRequest;
import fr.dinum.beta.gouv.doctorat.dto.MessageDto;
import fr.dinum.beta.gouv.doctorat.dto.MessageEnvoiRequest;
import fr.dinum.beta.gouv.doctorat.dto.MessageListeRequest;
import fr.dinum.beta.gouv.doctorat.dto.TableauDeBordCandidatItemDto;
import fr.dinum.beta.gouv.doctorat.entity.DemandeMiseEnRelation;
import fr.dinum.beta.gouv.doctorat.service.DemandeMiseEnRelationService;
import fr.dinum.beta.gouv.doctorat.service.EchangeService;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/candidat/demande-mise-en-relation")
public class DemandeMiseEnRelationController {

    private static final Logger log = LoggerFactory.getLogger(DemandeMiseEnRelationController.class);

    private final DemandeMiseEnRelationService service;
    private final EchangeService echangeService;
    private final Environment environment;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public DemandeMiseEnRelationController(DemandeMiseEnRelationService service,
                                           EchangeService echangeService,
                                           Environment environment) {
        this.service = service;
        this.echangeService = echangeService;
        this.environment = environment;
    }

    @GetMapping("/mes-demandes")
    public ResponseEntity<List<TableauDeBordCandidatItemDto>> mesDemandes() {
        String userId = getCurrentUserId();
        log.info("Chargement tableau de bord pour candidat {}", userId);
        return ResponseEntity.ok(service.listerDemandesParCandidat(userId));
    }

    @GetMapping
    public ResponseEntity<DemandeMiseEnRelationResponse> chargerDemande(
            @RequestParam("propositionTheseId") long propositionTheseId) {

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())) {
            return ResponseEntity.status(401).build();
        }
        String userId = getCurrentUserId();
        log.info("Chargement demande pour candidat {} et thèse {}", userId, propositionTheseId);

        Optional<DemandeMiseEnRelation> demande = service.chargerDemande(userId, propositionTheseId);

        if (demande.isEmpty()) {
            return ResponseEntity.ok(new DemandeMiseEnRelationResponse(
                    "Aucune demande existante", false));
        }

        DemandeMiseEnRelation d = demande.get();
        DemandeMiseEnRelationResponse response = new DemandeMiseEnRelationResponse(
                "Demande chargée", true);
        response.setId(d.getId());
        response.setMotivations(d.getMotivations());
        response.setRgpdConsent(d.getRgpdConsent());
        response.setStatut(d.getStatut().name());

        return ResponseEntity.ok(response);
    }

    @PostMapping(value = "/brouillon", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<DemandeMiseEnRelationResponse> sauvegarderBrouillon(
            @RequestParam("demande") String demandeJson,
            @RequestParam(value = "documents", required = false) List<MultipartFile> documents) {

        String userId = getCurrentUserId();
        DemandeMiseEnRelationRequest request = parseDemande(demandeJson);
        log.info("Sauvegarde brouillon pour candidat {} et thèse {}", userId, request.getIdPropositionThese());

        validateRequest(request);

        DemandeMiseEnRelation demande = service.sauvegarderBrouillon(userId, request, documents);

        DemandeMiseEnRelationResponse response = new DemandeMiseEnRelationResponse(
                "Brouillon enregistré", true);
        response.setId(demande.getId());

        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/archiver")
    public ResponseEntity<DemandeMiseEnRelationResponse> archiverDemande(
            @PathVariable("id") long id) {

        String userId = getCurrentUserId();
        log.info("Archivage demande {} pour candidat {}", id, userId);

        try {
            DemandeMiseEnRelation demande = service.archiverDemande(userId, id);
            DemandeMiseEnRelationResponse response = new DemandeMiseEnRelationResponse(
                    "Demande archivée", true);
            response.setId(demande.getId());
            return ResponseEntity.ok(response);
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/{id}/desarchiver")
    public ResponseEntity<DemandeMiseEnRelationResponse> desarchiverDemande(
            @PathVariable("id") long id) {

        String userId = getCurrentUserId();
        log.info("Désarchivage demande {} pour candidat {}", id, userId);

        try {
            DemandeMiseEnRelation demande = service.desarchiverDemande(userId, id);
            DemandeMiseEnRelationResponse response = new DemandeMiseEnRelationResponse(
                    "Demande désarchivée", true);
            response.setId(demande.getId());
            return ResponseEntity.ok(response);
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<DemandeMiseEnRelationResponse> envoyerDemande(
            @RequestParam("demande") String demandeJson,
            @RequestParam(value = "documents", required = false) List<MultipartFile> documents) {

        String userId = getCurrentUserId();
        DemandeMiseEnRelationRequest request = parseDemande(demandeJson);
        log.info("Envoi demande pour candidat {} et thèse {}", userId, request.getIdPropositionThese());

        validateRequest(request);

        service.envoyerDemande(userId, request, documents);

        return ResponseEntity.ok(new DemandeMiseEnRelationResponse(
                "Demande de mise en relation envoyée avec succès", true));
    }

    @PostMapping("/detail")
    public ResponseEntity<DemandeCandidatDetailResponse> detailDemande(
            @Valid @RequestBody MessageListeRequest request) {

        String userId = getCurrentUserId();
        log.info("Consultation du détail de la demande {} pour le candidat {}", request.getDemandeId(), userId);
        try {
            return ResponseEntity.ok(service.getDemandeDetailCandidat(userId, request.getDemandeId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/messages")
    public ResponseEntity<List<MessageDto>> listerMessages(
            @Valid @RequestBody MessageListeRequest request) {

        String userId = getCurrentUserId();
        try {
            return ResponseEntity.ok(echangeService.lister(userId, request.getDemandeId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/messages/envoyer")
    public ResponseEntity<MessageDto> envoyerMessage(
            @Valid @RequestBody MessageEnvoiRequest request) {

        String userId = getCurrentUserId();
        log.info("Envoi d'un message sur la demande {} par le candidat {}", request.getDemandeId(), userId);
        try {
            return ResponseEntity.ok(echangeService.envoyer(userId, request.getDemandeId(), request.getContenu()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/desister")
    public ResponseEntity<DemandeCandidatDetailResponse> seDesister(
            @Valid @RequestBody DesistementRequest request) {

        String userId = getCurrentUserId();
        log.info("Désistement du candidat {} sur la demande {}", userId, request.getDemandeId());
        try {
            service.seDesister(userId, request.getDemandeId(), request.getMotif());
            return ResponseEntity.ok(service.getDemandeDetailCandidat(userId, request.getDemandeId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @PostMapping("/annuler-desistement")
    public ResponseEntity<DemandeCandidatDetailResponse> annulerDesistement(
            @Valid @RequestBody MessageListeRequest request) {

        String userId = getCurrentUserId();
        boolean estProduction = environment.acceptsProfiles(Profiles.of("prod"));
        try {
            return ResponseEntity.ok(service.annulerDesistement(userId, request.getDemandeId(), estProduction));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    private DemandeMiseEnRelationRequest parseDemande(String json) {
        try {
            DemandeMiseEnRelationRequest request = objectMapper.readValue(json, DemandeMiseEnRelationRequest.class);
            if (request == null) {
                throw new IllegalArgumentException("Format de la demande invalide");
            }
            return request;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Format de la demande invalide");
        }
    }

    private void validateRequest(DemandeMiseEnRelationRequest request) {
        if (request.getIdPropositionThese() <= 0) {
            throw new IllegalArgumentException("ID de proposition invalide");
        }
        if (request.getMotivations() == null || request.getMotivations().isBlank()) {
            throw new IllegalArgumentException("Les motivations sont obligatoires");
        }
        if (request.getMotivations().length() > 3500) {
            throw new IllegalArgumentException("Les motivations ne doivent pas dépasser 3500 caractères");
        }
        if (request.getRgpdConsent() == null || !request.getRgpdConsent()) {
            throw new IllegalArgumentException("Le consentement RGPD est obligatoire");
        }
    }

    @PostMapping("/{id}/repasser-brouillon")
    public ResponseEntity<DemandeCandidatDetailResponse> repasserEnBrouillon(
            @PathVariable("id") long id) {

        String userId = getCurrentUserId();
        boolean estProduction = environment.acceptsProfiles(Profiles.of("prod"));
        try {
            return ResponseEntity.ok(service.repasserEnBrouillon(userId, id, estProduction));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(403).build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    private String getCurrentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth.getName();
    }
}
