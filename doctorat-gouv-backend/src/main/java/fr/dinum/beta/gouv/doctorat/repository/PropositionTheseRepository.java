package fr.dinum.beta.gouv.doctorat.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.enums.SourceThese;

@Repository
public interface PropositionTheseRepository extends JpaRepository<PropositionThese, Long>, JpaSpecificationExecutor<PropositionThese> {

	Optional<PropositionThese> findByMatricule(String matricule);
	
	// Vérifie si une proposition existe avec ce matricule et une dateMaj plus ancienne
    @Query("SELECT p FROM PropositionThese p WHERE p.matricule = :matricule AND (p.dateMaj IS NULL OR p.dateMaj < :dateMaj)")
    Optional<PropositionThese> findForUpdate(@Param("matricule") String matricule, @Param("dateMaj") LocalDateTime dateMaj);
    
    @Query("SELECT DISTINCT p.specialite FROM PropositionThese p WHERE p.specialite IS NOT NULL")
    List<String> findDistinctDisciplines();
    
	@Query("""
			SELECT DISTINCT p.uniteRechercheCodePostal
			FROM PropositionThese p
			WHERE p.uniteRechercheCodePostal IS NOT NULL
			ORDER BY p.uniteRechercheCodePostal ASC
			""")
	List<String> findDistinctLocalisations();

    @Query("SELECT DISTINCT p.uniteRechercheLibelle FROM PropositionThese p WHERE p.uniteRechercheLibelle IS NOT NULL")
    List<String> findDistinctLaboratoires();

    @Query("SELECT DISTINCT p.etablissementLibelle FROM PropositionThese p WHERE p.etablissementLibelle IS NOT NULL")
    List<String> findDistinctEcoles();
    
    /** Valeurs distinctes de domainesImpactListe */
    @Query("SELECT DISTINCT d FROM PropositionThese p JOIN p.domainesImpactListe d")
    List<String> findDistinctDomainesImpact();

    /** Valeurs distinctes de objectifsDeveloppementDurableListe */
    @Query("SELECT DISTINCT o FROM PropositionThese p JOIN p.objectifsDeveloppementDurableListe o")
    List<String> findDistinctObjectifsDurables();
    
    @Query("SELECT DISTINCT p.domaineScientifique FROM PropositionThese p")
	List<String> findDistinctDomainesScientifiques();
    
	@Query("""
		    SELECT p FROM PropositionThese p
		    WHERE p.source = :source
		      AND (p.active IS NULL OR p.active = TRUE)
		""")
	List<PropositionThese> findActiveBySource(@Param("source") SourceThese source);
	
	@Query("""
		    SELECT p FROM PropositionThese p
		    WHERE p.source = :source
		      AND p.annee = :annee
		      AND (p.active IS NULL OR p.active = TRUE)
		""")
	List<PropositionThese> findActiveBySourceAndAnnee(@Param("source") SourceThese source, @Param("annee") Integer annee);
	
	@Query("""
		    SELECT p FROM PropositionThese p
		    WHERE p.active IS NULL 
		    OR p.active = TRUE
		""")
	List<PropositionThese> findActivePropositions();
	
	@Query("""
		    SELECT p FROM PropositionThese p
		    left join fetch p.motsCles
		    left join fetch p.motsClesAnglais
		    WHERE p.active IS NULL 
		    OR p.active = TRUE
		""")
	Page<PropositionThese> findByActiveTrue(Pageable pageable);

	/**
	 * Offres actives hors une source donnée. Utilisé par l'export REST :
	 * les offres d'accompagnement internes (DOCTORAT_GOUV) ne sont jamais exportées.
	 */
	@Query("""
		    SELECT p FROM PropositionThese p
		    left join fetch p.motsCles
		    left join fetch p.motsClesAnglais
		    WHERE (p.active IS NULL OR p.active = TRUE)
		      AND (p.source IS NULL OR p.source <> :source)
		""")
	Page<PropositionThese> findByActiveTrueExcludingSource(@Param("source") SourceThese source, Pageable pageable);

    List<PropositionThese> findByIdIn(List<Long> ids);

    /** Sujets où l'e-mail (insensible à la casse) correspond à la direction ou à la codirection. */
    @Query("""
            SELECT p FROM PropositionThese p
            WHERE LOWER(TRIM(p.directionTheseEmail)) = LOWER(TRIM(:email))
               OR LOWER(TRIM(p.codirectionTheseEmail)) = LOWER(TRIM(:email))
        """)
    List<PropositionThese> findByDirecteurEmail(@Param("email") String email);

    /**
     * Sujets où l'e-mail correspond au <strong>directeur principal</strong> uniquement.
     *
     * <p>Utilisé pour la complétion du profil : un e-mail de codirection ne doit jamais
     * permettre de récupérer les métadonnées (établissement, école doctorale, laboratoire)
     * du directeur principal — ce serait une fuite d'information.</p>
     */
    @Query("""
            SELECT p FROM PropositionThese p
            WHERE LOWER(TRIM(p.directionTheseEmail)) = LOWER(TRIM(:email))
        """)
    List<PropositionThese> findByDirectionTheseEmail(@Param("email") String email);

    /** Sujets où l'ORCID correspond à la direction ou à la codirection. */
    @Query("""
            SELECT p FROM PropositionThese p
            WHERE TRIM(p.directionTheseOrcid) = TRIM(:orcid)
               OR TRIM(p.codirectionTheseOrcid) = TRIM(:orcid)
        """)
    List<PropositionThese> findByDirecteurOrcid(@Param("orcid") String orcid);

    List<PropositionThese> findByDateMajAfter(LocalDateTime depuis);
    
    @Query("""
            SELECT p FROM PropositionThese p
            WHERE p.albertDocumentId IS NOT NULL
        """)
    List<PropositionThese> findIndexedInAlbert();
    
    @Query("""
            SELECT p FROM PropositionThese p
            WHERE (p.active IS NULL OR p.active = TRUE)
            AND (p.albertDocumentId IS NULL 
                 OR p.dateMaj IS NOT NULL AND p.dateIndexationAlbert IS NOT NULL AND p.dateMaj > p.dateIndexationAlbert)
        """)
    List<PropositionThese> findNeedingIndexation();

    @Query("""
            SELECT p FROM PropositionThese p
            WHERE p.dateIndexationScaleway IS NOT NULL
        """)
    List<PropositionThese> findIndexedInScaleway();

    @Query("""
            SELECT p FROM PropositionThese p
            WHERE (p.active IS NULL OR p.active = TRUE)
            AND (p.dateIndexationScaleway IS NULL
                 OR p.dateMaj IS NOT NULL AND p.dateIndexationScaleway IS NOT NULL AND p.dateMaj > p.dateIndexationScaleway)
        """)
    List<PropositionThese> findNeedingIndexationScaleway();

    @Modifying
    @Query("UPDATE PropositionThese p SET p.dateIndexationScaleway = NULL WHERE p.dateIndexationScaleway IS NOT NULL")
    void clearDateIndexationScaleway();



    @Query("SELECT p FROM PropositionThese p WHERE p.dateIndexationScaleway IS NOT NULL AND p.active = FALSE")
    List<PropositionThese> findIndexedInactiveInScaleway(Pageable pageable);

    @Query("SELECT p FROM PropositionThese p WHERE (p.active IS NULL OR p.active = TRUE) AND (p.dateIndexationScaleway IS NULL OR (p.dateMaj IS NOT NULL AND p.dateIndexationScaleway IS NOT NULL AND p.dateMaj > p.dateIndexationScaleway))")
    List<PropositionThese> findNeedingIndexationScalewayBatch(Pageable pageable);
}
