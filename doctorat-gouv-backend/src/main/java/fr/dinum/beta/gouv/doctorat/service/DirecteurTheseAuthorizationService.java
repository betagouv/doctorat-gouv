package fr.dinum.beta.gouv.doctorat.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.repository.PropositionTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;
import fr.dinum.beta.gouv.doctorat.util.EmailUtils;

/**
 * Composant d'autorisation pour le rattachement directeur de thèse ↔ sujet.
 *
 * <p><strong>Deux périmètres distincts :</strong></p>
 * <ul>
 *   <li>{@link #findSujetsRattaches(String)} : sujets dont l'utilisateur est le
 *       <strong>directeur principal</strong> ({@code directionTheseEmail}). Seul ce
 *       périmètre ouvre un droit d'action (demandes, messages, fichiers, photos,
 *       notifications). L'ORCID n'est jamais utilisé comme clé d'accès : il est
 *       renseigné depuis PRC/ADUM et n'est pas modifiable, mais il ne doit pas
 *       permettre de s'approprier les sujets d'un autre directeur.</li>
 *   <li>{@link #findSujetsVisibles(String)} : sujets où l'utilisateur est directeur
 *       principal <strong>ou</strong> codirecteur. Réservé à l'affichage en lecture
 *       seule de « Mes offres ».</li>
 * </ul>
 */
@Service
public class DirecteurTheseAuthorizationService {

    private final UtilisateurRepository utilisateurRepository;
    private final PropositionTheseRepository propositionTheseRepository;

    public DirecteurTheseAuthorizationService(UtilisateurRepository utilisateurRepository,
                                              PropositionTheseRepository propositionTheseRepository) {
        this.utilisateurRepository = utilisateurRepository;
        this.propositionTheseRepository = propositionTheseRepository;
    }

    /**
     * Sujets autorisés : e-mail du compte = directeur principal uniquement.
     * Utilisé par toutes les vérifications d'accès et les actions sur les demandes.
     */
    public Map<Long, PropositionThese> findSujetsRattaches(String userId) {
        String email = emailOf(userId);
        Map<Long, PropositionThese> sujets = new LinkedHashMap<>();
        if (email == null) {
            return sujets;
        }
        ajouter(sujets, propositionTheseRepository.findByDirectionTheseEmail(email));
        return sujets;
    }

    /**
     * Sujets visibles en lecture seule : directeur principal ou codirecteur.
     * Ne confère aucun droit d'action sur le sujet ni sur ses demandes.
     */
    public Map<Long, PropositionThese> findSujetsVisibles(String userId) {
        String email = emailOf(userId);
        Map<Long, PropositionThese> sujets = new LinkedHashMap<>();
        if (email == null) {
            return sujets;
        }
        ajouter(sujets, propositionTheseRepository.findByDirectionOuCodirectionEmail(email));
        return sujets;
    }

    private String emailOf(String userId) {
        if (userId == null) {
            return null;
        }
        Utilisateur utilisateur = utilisateurRepository.findById(userId).orElse(null);
        return utilisateur != null ? EmailUtils.normalize(utilisateur.getEmail()) : null;
    }

    private static void ajouter(Map<Long, PropositionThese> sujets, List<PropositionThese> propositions) {
        if (propositions == null) {
            return;
        }
        for (PropositionThese p : propositions) {
            if (p.getId() != null) {
                sujets.putIfAbsent(p.getId(), p);
            }
        }
    }
}
