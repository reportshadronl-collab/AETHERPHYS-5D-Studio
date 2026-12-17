/**
 * ============================================================================
 * TERRA VIVA: ODYSSEY 1:1 — Paquete Exportable C++ para Unreal Engine 5
 * Tríada Adaptativa (FrameTimeSmoother, InputChannelSmoother & LodStreamingController)
 * ============================================================================
 * Autor original de módulos adaptativos: Héctor Bienvenido Reynoso Rodríguez
 * Ubicación y fecha: Santiago de los Caballeros, República Dominicana · 2026
 *
 * Licencias (Doble Esquema: Código Fuente vs. Documentación Técnica):
 * - Código fuente (*.h, *.cpp, *.cs, *.ts): MIT License
 * - Documentación técnica y notas de parámetros: Creative Commons Attribution 4.0 International (CC BY 4.0)
 *
 * Parámetros base calibrados:
 * - FrameTimeSmoother (FFrameTimeConfig):
 *     baseAlpha = 0.12 | regimeAlpha = 0.45 | outlierThreshold = 2.5
 *     regimeThreshold = 1.40 | regimeStreakRequired = 4
 * - InputChannelSmoother (FInputSmootherConfig):
 *     baseAlpha = 0.15 | regimeAlpha = 0.50 | outlierThreshold = 2.5
 *     regimeThreshold = 1.35 | regimeStreakRequired = 3 | maxDelta = 1000.0
 * - LodStreamingController (FStreamingControllerConfig):
 *     baseAlpha = 0.14 | regimeAlpha = 0.55 | outlierThreshold = 2.4
 *     regimeThreshold = 1.35 | regimeStreakRequired = 3 | maxSignalValue = 5000.0 | highLoadThreshold = 1.5
 * ============================================================================
 */
export const SMOOTHING_ATTRIBUTION_HEADER = `/*
 * ============================================================================
 * TERRA VIVA: ODYSSEY 1:1 — Adaptive Smoothing & Streaming Triad (UE5 C++)
 * ============================================================================
 * Original Author (Adaptive Triad): Héctor Bienvenido Reynoso Rodríguez
 * Origin: Santiago de los Caballeros, Dominican Republic (2026)
 *
 * Dual License Scheme:
 *   - Source Code (*.h, *.cpp, *.cs): MIT License
 *   - Technical Documentation & Parameter Guides: CC BY 4.0
 *     (https://creativecommons.org/licenses/by/4.0/)
 *
 * Base Parameter Specification:
 *   [FFrameTimeConfig / FrameTimeSmoother]
 *     - baseAlpha            = 0.12  (Suavizado EMA estable sin parpadeos)
 *     - regimeAlpha          = 0.45  (Adaptación rápida en caídas sostenidas)
 *     - outlierThreshold     = 2.5   (Multiplicador de desviación para outliers)
 *     - regimeThreshold      = 1.40  (Umbral relativo de cambio sostenido)
 *     - regimeStreakRequired = 4     (Fotogramas consecutivos para confirmar régimen)
 *
 *   [FInputSmootherConfig / InputChannelSmoother]
 *     - baseAlpha            = 0.15  (Filtrado de micro-oscilaciones de entrada)
 *     - regimeAlpha          = 0.50  (Respuesta ágil en giros/aceleración continua)
 *     - outlierThreshold     = 2.5   (Rechazo de picos aislados en sensores/puntero)
 *     - regimeThreshold      = 1.35  (Umbral relativo de desplazamiento sostenido)
 *     - regimeStreakRequired = 3     (Ciclos consecutivos para elevar regimeWeight)
 *     - maxDelta             = 1000.0 (Límite de seguridad por muestra)
 *
 *   [FStreamingControllerConfig / LodStreamingController]
 *     - baseAlpha            = 0.14  (Suavizado de demanda de streaming sin thrashing)
 *     - regimeAlpha          = 0.55  (Respuesta rápida ante desplazamientos sostenidos)
 *     - outlierThreshold     = 2.4   (Rechazo de picos aislados para no disparar cargas)
 *     - regimeThreshold      = 1.35  (Umbral relativo de cambio sostenido de densidad/velocidad)
 *     - regimeStreakRequired = 3     (Ciclos consecutivos para confirmar cambio de régimen)
 *     - maxSignalValue       = 5000.0 (Límite de seguridad de señal entrante)
 *     - highLoadThreshold    = 1.5   (Umbral de presión alta para StepDownLOD en Nanite/LOD)
 * ============================================================================
 */`;

export interface Ue5SourceFile {
  path: string;
  title: string;
  content: string;
}

export const UE5_SOURCE_FILES: Ue5SourceFile[] = [
  {
    path: 'Source/TerraViva/TerraViva.Build.cs',
    title: 'Configuración de Módulo (Build.cs)',
    content: `using UnrealBuildTool;

public class TerraViva : ModuleRules
{
    public TerraViva(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

        PublicDependencyModuleNames.AddRange(new string[]
        {
            "Core", "CoreUObject", "Engine", "InputCore", "EnhancedInput",
            "RenderCore", "RHI",
            "HTTP", "Json", "JsonUtilities", "WebSockets",
            "Niagara", "CesiumRuntime", "PCG", "AudioMixer", "Water", "ChaosVehicles"
        });
    }
}`,
  },
  {
    path: 'Source/TerraViva/Public/GeospatialOrientationMath.h',
    title: 'Matemática Geoespacial ECEF/ENU',
    content: `#pragma once

#include "CoreMinimal.h"
#include "CesiumGeoreference.h"

struct FGeoEntityTelemetry
{
    FString EntityId;
    FString Category;
    FString CallsignOrName;
    double Longitude = 0.0;
    double Latitude = 0.0;
    double AltitudeMeters = 0.0;
    float HeadingDeg = 0.0f;
    float VerticalRateMps = 0.0f;
    float SpeedMps = 0.0f;
    float BankAngleDeg = 0.0f;
};

class TERRAVIVA_API FGeospatialOrientationMath
{
public:
    static FRotator ComputeEastNorthUpRotation(const FGeoEntityTelemetry& Telemetry)
    {
        float PitchDeg = 0.0f;
        if (Telemetry.SpeedMps > 1.0f)
        {
            const float Ratio = FMath::Clamp(Telemetry.VerticalRateMps / Telemetry.SpeedMps, -0.6f, 0.6f);
            PitchDeg = FMath::RadiansToDegrees(FMath::Asin(Ratio));
        }
        const float YawFromEast = 90.0f - Telemetry.HeadingDeg;
        const float ClampedRoll = FMath::Clamp(Telemetry.BankAngleDeg, -35.0f, 35.0f);
        return FRotator(PitchDeg, YawFromEast, ClampedRoll);
    }
};`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaWorldManager.h',
    title: 'Orquestador Planetario (ATerraVivaWorldManager)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GeospatialOrientationMath.h"
#include "Interfaces/IHttpRequest.h"
#include "TerraVivaWorldManager.generated.h"

class ACesiumGeoreference;
class ALiveVehicleSpawner;
class ADynamicWeatherController;

UENUM(BlueprintType)
enum class EWorldViewScale : uint8
{
    Orbital,
    Atmospheric,
    StreetLevel
};

UCLASS()
class TERRAVIVA_API ATerraVivaWorldManager : public AActor
{
    GENERATED_BODY()
public:
    ATerraVivaWorldManager();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaTime) override;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Bridge")
    FString DataBridgeBaseUrl = TEXT("http://127.0.0.1:3000/api/bridge");

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<ACesiumGeoreference> Georeference;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Systems")
    TObjectPtr<ALiveVehicleSpawner> VehicleSpawner;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Systems")
    TObjectPtr<ADynamicWeatherController> WeatherController;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Navigation")
    void TravelToGeoCoordinate(double Longitude, double Latitude, double AltitudeMeters);

private:
    void PollNearbyWorldSlice();
    void OnSliceResponseReceived(FHttpRequestPtr Request, FHttpResponsePtr Response, bool bWasSuccessful);
    float TimeSinceLastPoll = 0.0f;
    double ActiveFocusLon = -3.703790;
    double ActiveFocusLat = 40.416775;
    double ActiveFocusAlt = 650.0;
};`,
  },
  {
    path: 'Source/TerraViva/Public/DynamicWeatherController.h',
    title: 'Clima, Nubes Orgánicas en Frustum e Incendios Civiles (ADynamicWeatherController)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DynamicWeatherController.generated.h"

class UMaterialParameterCollection;
class UNiagaraComponent;
class UInstancedStaticMeshComponent;

USTRUCT(BlueprintType)
struct FCloudBankCluster
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite) FVector CenterMeters = FVector::ZeroVector;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FVector2D WindVelocityMps = FVector2D(1.8f, 0.4f);
    UPROPERTY(EditAnywhere, BlueprintReadWrite) int32 LobeCount = 3;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BoundingRadiusMeters = 38.0f;
};

UCLASS()
class TERRAVIVA_API ADynamicWeatherController : public AActor
{
    GENERATED_BODY()
public:
    ADynamicWeatherController();

    UPROPERTY(EditAnywhere, Category = "TerraViva|Weather")
    TObjectPtr<UMaterialParameterCollection> GlobalWeatherMPC;

    UPROPERTY(EditAnywhere, Category = "TerraViva|Weather")
    TObjectPtr<UNiagaraComponent> LocalPrecipitationNiagara;

    UPROPERTY(VisibleAnywhere, Category = "TerraViva|Clouds")
    TObjectPtr<UInstancedStaticMeshComponent> CloudLobePoolISM;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Clouds")
    int32 MaxPooledCloudLobes = 68;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Weather")
    void ApplyLiveWeatherSnapshot(float WindSpeedMps, float WindDirectionDeg, float PrecipIntensity);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Clouds")
    int32 UpdateFrustumCulledCloudBanks(const TArray<FCloudBankCluster>& LatentBanks, float DeltaTime, float CloudScale);
};`,
  },
  {
    path: 'Source/TerraViva/Public/DiegeticRadioComponent.h',
    title: 'Radio Diegética 3D (ADiegeticRadioComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/AudioComponent.h"
#include "DiegeticRadioComponent.generated.h"

class USoundWaveProcedural;

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API ADiegeticRadioComponent : public UAudioComponent
{
    GENERATED_BODY()
public:
    ADiegeticRadioComponent();
    virtual void BeginPlay() override;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Radio")
    void TuneNearestLocalStation(double Longitude, double Latitude);

    void PushDecodedAudioPcm(const TArray<uint8>& PcmBytes);
private:
    UPROPERTY()
    TObjectPtr<USoundWaveProcedural> ProceduralStreamWave;
};`,
  },
  {
    path: 'Source/TerraViva/Public/OrbitalSatelliteSubsystem.h',
    title: 'Satélites, EEI y Lanzamientos Espaciales (UOrbitalSatelliteSubsystem)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "OrbitalSatelliteSubsystem.generated.h"

USTRUCT(BlueprintType)
struct FOrbitalObjectTelemetry
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly) FString NoradId;
    UPROPERTY(BlueprintReadOnly) FString DisplayName;
    UPROPERTY(BlueprintReadOnly) double AltitudeKm = 420.0;
    UPROPERTY(BlueprintReadOnly) float InclinationDeg = 51.6f;
    UPROPERTY(BlueprintReadOnly) FVector EcefPositionKm = FVector::ZeroVector;
};

UCLASS()
class TERRAVIVA_API UOrbitalSatelliteSubsystem : public UTickableWorldSubsystem
{
    GENERATED_BODY()
public:
    virtual void Tick(float DeltaTime) override;
    virtual TStatId GetStatId() const override { RETURN_QUICK_DECLARE_CYCLE_STAT(UOrbitalSatelliteSubsystem, STATGROUP_Tickables); }

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Space")
    void FocusAstronomicalCamera(const FString& SatelliteId);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Space")
    void TriggerSpaceportLaunch(const FString& PadName); // e.g. Cape Canaveral, Kourou
};`,
  },
  {
    path: 'Source/TerraViva/Public/CivilRescueAndFireSystem.h',
    title: 'Incendios Forestales, Ciclones y Ayuda Civil (ACivilRescueAndFireSystem)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CivilRescueAndFireSystem.generated.h"

class UNiagaraComponent;

UCLASS()
class TERRAVIVA_API ACivilRescueAndFireSystem : public AActor
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Fire")
    float FireIntensity = 1.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Fire")
    float AircraftWaterTankNormalized = 0.0f;

    UPROPERTY(EditAnywhere, Category = "TerraViva|VFX")
    TObjectPtr<UNiagaraComponent> WindTiltedSmokeNiagara;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Rescue")
    void ScoopWaterFromOceanOrDam(float DeltaTime);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Rescue")
    void ReleaseWaterDropOverPerimeter(const FVector& DropOrigin);
};`,
  },
  {
    path: 'Source/TerraViva/Public/WildlifePhotoComponent.h',
    title: 'Biodiversidad y Modo Cámara Naturalista (UWildlifePhotoComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "WildlifePhotoComponent.generated.h"

USTRUCT(BlueprintType)
struct FSpeciesFieldRecord
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly) FString SpeciesId;
    UPROPERTY(BlueprintReadOnly) FString CommonName;
    UPROPERTY(BlueprintReadOnly) FString ScientificName;
    UPROPERTY(BlueprintReadOnly) FString Biome;
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UWildlifePhotoComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera")
    float TelephotoZoomFov = 28.0f;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Wildlife")
    bool EvaluateViewfinderTarget(FSpeciesFieldRecord& OutSpecies, float& OutDistanceMeters) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Wildlife")
    void CaptureToFieldEncyclopedia();
};`,
  },
  {
    path: 'Source/TerraViva/Public/InfrastructureWorldLayer.h',
    title: 'Represas, Bikeshare y Cables Submarinos (AInfrastructureWorldLayer)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "InfrastructureWorldLayer.generated.h"

UCLASS()
class TERRAVIVA_API AInfrastructureWorldLayer : public AActor
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Infrastructure")
    void SetSubmarineCablesVisible(bool bVisible);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Infrastructure")
    void MountNearestBikeshare(APawn* ExplorerPawn);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Infrastructure")
    void UpdateHydroDamSpillwayFlow(float FlowRateCubicMetersPerSec);
};`,
  },
  {
    path: 'Source/TerraViva/Public/WaveThermo5DComponent.h',
    title: 'Física de Ondas y Termodinámica 5D (UWaveThermo5DComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "WaveThermo5DComponent.generated.h"

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UWaveThermo5DComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Physics5D")
    float GravityScale = 1.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Physics5D")
    float AmbientTempKelvin = 294.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Physics5D")
    float FifthDimCoupling = 0.65f;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Physics5D")
    float ComputeThermalBuoyancyLift(const FVector& WorldPos) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Physics5D")
    void EmitGravitoThermalPulse(const FVector& Origin);
};`,
  },
  {
    path: 'Source/TerraViva/Public/VoiceCompanionComponent.h',
    title: 'Asistente de Voz IA y Ciudadanos NPC (UVoiceCompanionComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "VoiceCompanionComponent.generated.h"

USTRUCT(BlueprintType)
struct FNpcCitizenContext
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly) FString CitizenId;
    UPROPERTY(BlueprintReadOnly) FString DisplayName;
    UPROPERTY(BlueprintReadOnly) FString RoleTitle;
    UPROPERTY(BlueprintReadOnly) FString DistrictName;
    UPROPERTY(BlueprintReadOnly) FString ActiveTopicHint;
    UPROPERTY(BlueprintReadOnly) FString CountryName;
    UPROPERTY(BlueprintReadOnly) FString PlayerReactionCue;
    UPROPERTY(BlueprintReadOnly) bool bShelteringUnderCover = false;
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UVoiceCompanionComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Voice")
    void SubmitUserUtterance(const FString& Transcript, const FNpcCitizenContext& NearestNpc);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Voice")
    void SpeakSubtitleWithTTS(const FString& SpeakerName, const FString& LineText, bool bIsNpcVoice);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Voice")
    void TriggerNpcConversationGesture(const FString& CitizenId, float DurationSeconds = 5.5f);
};`,
  },
  {
    path: 'Source/TerraViva/Public/CinematicSceneDirector.h',
    title: 'Director de Cámaras Cinematográficas (ACinematicSceneDirector)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CinematicSceneDirector.generated.h"

UENUM(BlueprintType)
enum class ECinematicShotPreset : uint8
{
    None,
    OrbitalEpic,
    DroneFollow,
    DocumentaryTour
};

UCLASS()
class TERRAVIVA_API ACinematicSceneDirector : public AActor
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cinema")
    ECinematicShotPreset ActivePreset = ECinematicShotPreset::None;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cinema")
    void SetCinematicPreset(ECinematicShotPreset NewPreset);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cinema")
    void SaveTravelMemory(const FString& Title, const FString& CityId);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cinema")
    void ReplayTravelMemory(const FString& MemoryId);
};`,
  },
  {
    path: 'Source/TerraViva/Public/StreetLevelDetailSpawner.h',
    title: 'Reconstrucción a Nivel de Calle Chunked / Mapillary (AStreetLevelDetailSpawner)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "StreetLevelDetailSpawner.generated.h"

class UInstancedStaticMeshComponent;

UCLASS()
class TERRAVIVA_API AStreetLevelDetailSpawner : public AActor
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Culling")
    float SpatialChunkSizeMeters = 152.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Culling")
    float StreetLodCullRadiusMeters = 290.0f;

    UPROPERTY(VisibleAnywhere, Category = "TerraViva|StreetLevel")
    TObjectPtr<UInstancedStaticMeshComponent> BalconyMeshes;

    UPROPERTY(VisibleAnywhere, Category = "TerraViva|StreetLevel")
    TObjectPtr<UInstancedStaticMeshComponent> StorefrontAwnings;

    UPROPERTY(VisibleAnywhere, Category = "TerraViva|StreetLevel")
    TObjectPtr<UInstancedStaticMeshComponent> CurbAndBollardChunks;

    UPROPERTY(VisibleAnywhere, Category = "TerraViva|StreetLevel")
    TObjectPtr<UInstancedStaticMeshComponent> BistroCafeParasols;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|StreetLevel")
    void FocusStreetViewpoint(const FString& PointOfInterestId);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|StreetLevel")
    void UpdateWetAsphaltReflections(float RainIntensity);
};`,
  },
  {
    path: 'Source/TerraViva/Public/TransitAndDirectionsSubsystem.h',
    title: 'Trenes Multi-Servicio y Rutas A -> B (UTransitAndDirectionsSubsystem)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "TransitAndDirectionsSubsystem.generated.h"

UENUM(BlueprintType)
enum class ERailServiceType : uint8
{
    UrbanTram,
    RegionalCommuter,
    HighSpeedExpress
};

UCLASS()
class TERRAVIVA_API UTransitAndDirectionsSubsystem : public UWorldSubsystem
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Transit")
    void SpawnRailCorridor(ERailServiceType ServiceType, const TArray<FVector>& SplinePoints);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Directions")
    float ComputePointToPointRoute(const FString& OriginWaypointId, const FString& DestinationWaypointId, TArray<FVector>& OutSpline);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Directions")
    void FollowActiveRoute(bool bEnableCameraTrack);
};`,
  },
  {
    path: 'Source/TerraViva/Public/UrbanViewpointsAndAirQuality.h',
    title: 'Miradores 3D (Viewshed), Barrios y Calidad GNSS (AUrbanViewpointsAndAirQuality)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "UrbanViewpointsAndAirQuality.generated.h"

UENUM(BlueprintType)
enum class EAirQualityTier : uint8
{
    Good,
    Moderate,
    Hazy
};

USTRUCT(BlueprintType)
struct FGnssNavigationQuality
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) int32 SignalPercent = 96;
    UPROPERTY(BlueprintReadOnly) int32 LockedSatellites = 11;
    UPROPERTY(BlueprintReadOnly) float Hdop = 0.9f;
    UPROPERTY(BlueprintReadOnly) FString StatusLabel = TEXT("Optima");
};

UCLASS()
class TERRAVIVA_API AUrbanViewpointsAndAirQuality : public AActor
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Viewpoints")
    void JumpToPublicViewpoint(const FString& ViewpointId);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Viewpoints")
    void ProjectViewshedCoverage(const FVector& MastLocation, const FVector& LookTarget, float SectorRadiusMeters = 56.0f, float HorizontalFovDeg = 54.0f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Neighborhoods")
    FString ResolveNeighborhoodAtLocation(const FVector& WorldPos) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Atmosphere")
    void ApplyAirQualityScattering(EAirQualityTier Tier);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|GNSS")
    FGnssNavigationQuality EvaluateGnssSignalQuality(bool bSatellitesEnabled, int32 VisibleOverheadSats, float WeatherAttenuation, float UrbanCanyonDensity) const;
};`,
  },
  {
    path: 'Source/TerraViva/Public/WorldAnnotationsComponent.h',
    title: 'Anotaciones 3D en Terreno y Línea de Tiempo 4D (UWorldAnnotationsComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "WorldAnnotationsComponent.generated.h"

UENUM(BlueprintType)
enum class EWorldAnnotationKind : uint8
{
    Marker,
    Route,
    Area
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UWorldAnnotationsComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Annotations")
    void PlaceTerrainAnnotation(EWorldAnnotationKind Kind, const TArray<FVector>& WorldPoints, const FString& Label);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Timeline4D")
    void SetTimeline4DPlayback(bool bPlaying, float TimeScaleMultiplier);
};`,
  },
  {
    path: 'Source/TerraViva/Public/ExpeditionDataPackManager.h',
    title: 'Centros de Datos y Escenas Guardables (UExpeditionDataPackManager)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "ExpeditionDataPackManager.generated.h"

UCLASS()
class TERRAVIVA_API UExpeditionDataPackManager : public UGameInstanceSubsystem
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|DataPacks")
    FString ExportCurrentExpeditionJson(const FString& PackName) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|DataPacks")
    bool ImportExpeditionJson(const FString& JsonPayload);
};`,
  },
  {
    path: 'Source/TerraViva/Public/OpticalSensorPostProcess.h',
    title: 'Filtros Ópticos Civiles y Post-Procesado (UOpticalSensorPostProcess)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/PostProcessComponent.h"
#include "OpticalSensorPostProcess.generated.h"

UENUM(BlueprintType)
enum class EOpticalFilterMode : uint8
{
    Normal,
    CineNoir,
    NightVision,
    ThermalRescue
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UOpticalSensorPostProcess : public UPostProcessComponent
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Optics")
    EOpticalFilterMode ActiveFilter = EOpticalFilterMode::Normal;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Optics")
    void SetOpticalFilterMode(EOpticalFilterMode NewMode);
};`,
  },
  {
    path: 'Source/TerraViva/Public/CivilFleetSpawner.h',
    title: 'Variedad de Flota 3D Civil y Cabina de Piloto (ACivilFleetSpawner)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CivilFleetSpawner.generated.h"

UENUM(BlueprintType)
enum class ECivilVehicleClass : uint8
{
    CommercialAirliner,
    ExecutiveJet,
    RescueHelicopter,
    CargoVessel,
    CruiseLiner,
    OrbitalRocket
};

UCLASS()
class TERRAVIVA_API ACivilFleetSpawner : public AActor
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Fleet")
    AActor* SpawnCivilVehicle(ECivilVehicleClass VehicleClass, const FTransform& SpawnTransform);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Camera")
    void TogglePilotCockpitView(bool bFirstPersonCockpit);
};`,
  },
  {
    path: 'Source/TerraViva/Public/ShareableSceneBookmark.h',
    title: 'Enlaces de Escena, Cercanías y Controles Rápidos (UShareableSceneBookmark)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "ShareableSceneBookmark.generated.h"

UCLASS()
class TERRAVIVA_API UShareableSceneBookmark : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Share")
    static FString EncodeSceneShareCode(const FVector& CameraPos, const FVector& LookTarget, const FString& CityId, float SolarHourUtc);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Share")
    static bool ApplySceneShareCode(const FString& ShareCode, APlayerController* PlayerController);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Nearby")
    static TArray<FString> QueryNearbyEntitiesKm(const FVector& OriginLocation, float RadiusKm);
};`,
  },
  {
    path: 'Source/TerraViva/Public/HazardZoneEvolution4D.h',
    title: 'Capas de Zona Seleccionables y Evolución 4D (UHazardZoneEvolution4D)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "HazardZoneEvolution4D.generated.h"

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UHazardZoneEvolution4D : public UActorComponent
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Zones4D")
    void SelectAndHighlightZone(FName ZoneId);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Zones4D")
    void EvaluateZoneAtTimelineOffset(FName ZoneId, float TimelineOffsetHours, float& OutAreaKm2, float& OutSeverityPct);
};`,
  },
  {
    path: 'Source/TerraViva/Public/MapStackMaterialController.h',
    title: 'Estilos de Terreno y Map Stack (UMapStackMaterialController)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "MapStackMaterialController.generated.h"

UENUM(BlueprintType)
enum class EMapStackStyle : uint8
{
    SatRelief,
    OsmStreets,
    TopoNight
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UMapStackMaterialController : public UActorComponent
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|MapStack")
    EMapStackStyle ActiveStyle = EMapStackStyle::SatRelief;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|MapStack")
    void ApplyMapStyle(EMapStackStyle NewStyle);
};`,
  },
  {
    path: 'Source/TerraViva/Public/WorldWhiteboardComponent.h',
    title: 'Pizarra 3D, Dibujo y Medición por Voz/Clic (UWorldWhiteboardComponent)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "WorldWhiteboardComponent.generated.h"

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UWorldWhiteboardComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Whiteboard")
    void RenameAndRecolorAnnotation(FName AnnotationId, const FString& NewLabel, FLinearColor Color);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Whiteboard")
    float MeasureDistanceMeters(const FVector& PointA, const FVector& PointB) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Whiteboard")
    bool ExecuteVoiceWhiteboardCommand(const FString& SpokenCommand);
};`,
  },
  {
    path: 'Source/TerraViva/Public/SatellitePassPredictor.h',
    title: 'Predictor de Pasos de Satélites y Visibilidad (USatellitePassPredictor)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "SatellitePassPredictor.generated.h"

USTRUCT(BlueprintType)
struct FSatellitePassWindow
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly)
    FString SatelliteName;

    UPROPERTY(BlueprintReadOnly)
    float ElevationDeg = 0.0f;

    UPROPERTY(BlueprintReadOnly)
    bool bVisibleNow = false;

    UPROPERTY(BlueprintReadOnly)
    int32 NextPassMinutes = 0;
};

UCLASS()
class TERRAVIVA_API USatellitePassPredictor : public UWorldSubsystem
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Orbit")
    TArray<FSatellitePassWindow> ComputePassesOverGeo(double Latitude, double Longitude) const;
};`,
  },
  {
    path: 'Source/TerraViva/Public/EventReconstructionDirector.h',
    title: 'Reconstrucción Guiada Antes/Durante/Después (AEventReconstructionDirector)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "EventReconstructionDirector.generated.h"

UENUM(BlueprintType)
enum class EEventReconstructionPhase : uint8
{
    Before,
    During,
    After
};

UCLASS()
class TERRAVIVA_API AEventReconstructionDirector : public AActor
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintCallable, Category = "TerraViva|Events4D")
    void JumpToReconstructionPhase(FName EventKind, EEventReconstructionPhase Phase);
};`,
  },
  {
    path: 'Source/TerraViva/Public/GlobalCityCatalogSubsystem.h',
    title: 'Catálogo Global Escalable y Síntesis por Coordenadas (UGlobalCityCatalogSubsystem)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Engine/DataTable.h"
#include "Subsystems/WorldSubsystem.h"
#include "GlobalCityCatalogSubsystem.generated.h"

UENUM(BlueprintType)
enum class EContinentRegion : uint8
{
    Americas,
    Europe,
    AsiaMidEast,
    Africa,
    Oceania
};

UENUM(BlueprintType)
enum class ECityRegionBiome : uint8
{
    Mediterranean,
    AtlanticNorth,
    Nordic,
    TropicalCoastal,
    AndeanHighland,
    SubtropicalUrban,
    EastAsianMetro,
    TropicalAsian,
    AridOasis,
    SavannaPlateau,
    OceanicHarbor
};

USTRUCT(BlueprintType)
struct FCityCatalogEntry : public FTableRowBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    FName CityId = NAME_None;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    FText DisplayName;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    FText CountryName;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    EContinentRegion Continent = EContinentRegion::Europe;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    ECityRegionBiome Biome = ECityRegionBiome::Mediterranean;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    double LatitudeDeg = 0.0;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    double LongitudeDeg = 0.0;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    float ClimateBiasKelvin = 0.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    bool bHasCoastline = false;

    UPROPERTY(EditAnywhere, BlueprintReadWrite)
    TArray<FText> DistrictNames;
};

UCLASS()
class TERRAVIVA_API UGlobalCityCatalogSubsystem : public UWorldSubsystem
{
    GENERATED_BODY()
public:
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "TerraViva|Catalog")
    TObjectPtr<UDataTable> GlobalCityDataTable;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Catalog")
    TArray<FCityCatalogEntry> QueryByContinent(EContinentRegion Continent) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Catalog")
    FCityCatalogEntry ResolveOrSynthesizeGeoCity(double LatitudeDeg, double LongitudeDeg, const FString& OptionalLabel) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Catalog")
    bool FindNearestCatalogCity(double LatitudeDeg, double LongitudeDeg, double MaxDistanceKm, FCityCatalogEntry& OutCity) const;
};`,
  },
  {
    path: 'Source/TerraViva/Public/RegionalCityProceduralGenerator.h',
    title: 'Arquitectura Multi-Arquetipo, Barrios y Biomas (ARegionalCityProceduralGenerator)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GlobalCityCatalogSubsystem.h"
#include "RegionalCityProceduralGenerator.generated.h"

UENUM(BlueprintType)
enum class EFacadeArchitecturalStyle : uint8
{
    EuropeanStone,
    ModernGlass,
    TropicalPastel,
    BrickIndustrial,
    NordicTimber,
    DesertLimestone
};

UENUM(BlueprintType)
enum class EBuildingSilhouetteArchetype : uint8
{
    SteppedTower,
    TerracedMidrise,
    PitchedHistoric,
    CylindricalTower
};

UENUM(BlueprintType)
enum class EUrbanBlockTemplate : uint8
{
    CourtyardPerimeter,
    TwinPlazaSlabs,
    DiagonalFlagship,
    StaggeredRowhouses,
    CornerLandmark,
    NeighborhoodSquare
};

UENUM(BlueprintType)
enum class EBiomeTreeSpecies : uint8
{
    Broadleaf,
    CoastalPalm,
    Conifer
};

UENUM(BlueprintType)
enum class ECityLodTier : uint8
{
    LOD0_StreetDetail,
    LOD1_MidMassing,
    LOD2_SkylinePeriphery
};

UCLASS()
class TERRAVIVA_API ARegionalCityProceduralGenerator : public AActor
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    double OrbitalUnloadAltitudeMeters = 1800000.0;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Scale1to1")
    float BlockGridSpacingMeters = 76.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Scale1to1")
    float AvenueWidthMeters = 16.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Scale1to1")
    float BlockSlabSizeMeters = 58.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Scale1to1")
    float CoreRadiusMeters = 456.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Scale1to1")
    float PeripheryRadiusMeters = 880.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|LOD")
    float LodHighDetailRadiusMeters = 300.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|LOD")
    float LodMidDetailRadiusMeters = 620.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    FName LoadedCityId = NAME_None;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|LOD")
    ECityLodTier CalculateBlockLodTier(const FVector& BlockCenterCm, const FVector& PlayerLocationCm) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Architecture")
    EBuildingSilhouetteArchetype SelectBuildingArchetype(float HeightMeters, EFacadeArchitecturalStyle FacadeStyle, int32 SeedRoll) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Architecture")
    EBiomeTreeSpecies ResolveBiomeFoliageSpecies(ECityRegionBiome Biome, int32 SeedRoll) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Procedural")
    void LoadAndGenerateCityAsync(const FCityCatalogEntry& CityEntry, EFacadeArchitecturalStyle FacadeStyle, float SkylineDensity);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Procedural")
    void UnloadCitySector();
};`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaVehicleMovementSet.h',
    title: 'Multi-Mode Vehicle & Character Physics (Pedestrian, Bicycle, Car, Boat, Aircraft)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "TerraVivaVehicleMovementSet.generated.h"

UENUM(BlueprintType)
enum class ETerraVivaMobilityMode : uint8
{
    Foot,
    Bicycle,
    CityCar,
    HarborBoat,
    RescueAircraft,
    CockpitFirstPerson
};

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API UTerraVivaPedestrianMovementComponent : public UCharacterMovementComponent
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Pedestrian")
    float WalkSpeedMps = 6.2f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Pedestrian")
    float SprintSpeedMps = 12.2f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Pedestrian")
    float BicycleLeanAngleMaxDeg = 19.5f;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Pedestrian")
    void ApplySlidingCollisionDeflection(const FHitResult& Hit, FVector& InOutVelocity);
};

UCLASS()
class TERRAVIVA_API ATerraVivaCityCarPawn : public APawn
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Car")
    float WheelbaseMeters = 2.55f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Car")
    float MaxSteerLowSpeedDeg = 32.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Car")
    float MaxSteerHighSpeedDeg = 13.7f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Car")
    bool bNightOrWeatherHeadlightsActive = false;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Car")
    float SuspensionPitchRad = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Car")
    float CorneringRollRad = 0.0f;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Car")
    void StepAckermannAndSuspension(float Throttle, float SteerInput, bool bHandbrake, bool bSport, float DeltaSeconds);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Car")
    void SetHeadlightsOverride(bool bEnabled);
};

UCLASS()
class TERRAVIVA_API ATerraVivaBoatPawn : public APawn
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Boat")
    float HydrodynamicDragRate = 0.85f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Boat")
    float WaveSwellAmplitudeMeters = 0.24f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Boat")
    float RudderAngleRad = 0.0f;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Boat")
    void StepHydrodynamics(float Throttle, float RudderInput, bool bTurbo, float SwellFactor, float DeltaSeconds);
};

UCLASS()
class TERRAVIVA_API ATerraVivaAircraftPawn : public APawn
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Aircraft")
    float BankToTurnAuthority = 1.12f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Aircraft")
    bool bCockpitViewActive = false;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Aircraft")
    void StepCoordinatedFlight(float PitchInput, float RollInput, float YawInput, bool bBoost, bool bAirbrake, bool bLevelHold, float DeltaSeconds);
};`,
  },
  {
    path: 'Source/TerraViva/Public/SmartFollowCameraComponent.h',
    title: 'Smart Damped Follow Camera with Building Anti-Clipping & Mode Blending',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/SpringArmComponent.h"
#include "TerraVivaVehicleMovementSet.h"
#include "TerraVivaInputSmootherSubsystem.h"
#include "SmartFollowCameraComponent.generated.h"

class UCameraComponent;
class UChaosVehicleMovementComponent;

UCLASS(ClassGroup=(TerraViva), meta=(BlueprintSpawnableComponent))
class TERRAVIVA_API USmartFollowCameraComponent : public USpringArmComponent
{
    GENERATED_BODY()
public:
    USmartFollowCameraComponent();

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera")
    float FollowDampingSpeed = 6.2f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera")
    float MinGroundClearanceMeters = 0.85f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera")
    float CockpitBlendAlpha = 0.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera")
    float TransitionRemainingSeconds = 0.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother YawSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother PitchSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother LocationXSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother LocationYSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother LocationZSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother FovSmoother;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Camera|Smoother")
    FInputChannelSmoother TelemetrySmoother;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Camera")
    void BeginModeTransition(ETerraVivaMobilityMode TargetMode, float DurationSeconds = 0.75f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Camera")
    FVector ResolveAntiClippingSweep(const FVector& FocusPoint, const FVector& DesiredCameraLocation) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Camera")
    float ComputeAdaptiveFov(ETerraVivaMobilityMode ActiveMode, float NormalizedSpeed, bool bBoostActive) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Camera|Smoother")
    void UpdateSmoothedCameraRig(
        const FVector2D& RawEnhancedLookAxis,
        const FVector& TargetWorldLocation,
        float RawSpeedMps,
        ETerraVivaMobilityMode ActiveMode,
        bool bBoostActive,
        UCameraComponent* CineOrFollowCamera,
        float DeltaSeconds
    );
};`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaWorldManager.cpp',
    title: 'Implementación Orquestador Planetario (TerraVivaWorldManager.cpp)',
    content: `#include "TerraVivaWorldManager.h"
#include "LiveVehicleSpawner.h"
#include "DynamicWeatherController.h"
#include "CesiumGeoreference.h"
#include "HttpModule.h"
#include "Interfaces/IHttpResponse.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

ATerraVivaWorldManager::ATerraVivaWorldManager()
{
    PrimaryActorTick.bCanEverTick = true;
}

void ATerraVivaWorldManager::BeginPlay()
{
    Super::BeginPlay();
    if (Georeference)
    {
        Georeference->SetOriginLongitudeLatitudeHeight(FVector(ActiveFocusLon, ActiveFocusLat, ActiveFocusAlt));
    }
    PollNearbyWorldSlice();
}

void ATerraVivaWorldManager::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);
    TimeSinceLastPoll += DeltaTime;
    if (TimeSinceLastPoll >= 1.5f)
    {
        TimeSinceLastPoll = 0.0f;
        PollNearbyWorldSlice();
    }
}

void ATerraVivaWorldManager::TravelToGeoCoordinate(double Longitude, double Latitude, double AltitudeMeters)
{
    ActiveFocusLon = FMath::Clamp(Longitude, -180.0, 180.0);
    ActiveFocusLat = FMath::Clamp(Latitude, -85.0, 85.0);
    ActiveFocusAlt = FMath::Max(0.0, AltitudeMeters);

    if (Georeference)
    {
        Georeference->SetOriginLongitudeLatitudeHeight(FVector(ActiveFocusLon, ActiveFocusLat, ActiveFocusAlt));
    }
    PollNearbyWorldSlice();
}

void ATerraVivaWorldManager::PollNearbyWorldSlice()
{
    const FString Url = FString::Printf(TEXT("%s?lat=%.5f&lon=%.5f&alt=%.1f"),
        *DataBridgeBaseUrl, ActiveFocusLat, ActiveFocusLon, ActiveFocusAlt);

    TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
    Request->SetURL(Url);
    Request->SetVerb(TEXT("GET"));
    Request->OnProcessRequestComplete().BindUObject(this, &ATerraVivaWorldManager::OnSliceResponseReceived);
    Request->ProcessRequest();
}

void ATerraVivaWorldManager::OnSliceResponseReceived(FHttpRequestPtr Request, FHttpResponsePtr Response, bool bWasSuccessful)
{
    if (!bWasSuccessful || !Response.IsValid() || Response->GetResponseCode() != 200)
    {
        return;
    }

    TSharedPtr<FJsonObject> RootObj;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Response->GetContentAsString());
    if (!FJsonSerializer::Deserialize(Reader, RootObj) || !RootObj.IsValid())
    {
        return;
    }

    const TSharedPtr<FJsonObject>* WeatherObj = nullptr;
    if (WeatherController && RootObj->TryGetObjectField(TEXT("weather"), WeatherObj))
    {
        const float WindMps = static_cast<float>((*WeatherObj)->GetNumberField(TEXT("windMps")));
        const float WindDeg = static_cast<float>((*WeatherObj)->GetNumberField(TEXT("windDeg")));
        const float Precip = static_cast<float>((*WeatherObj)->GetNumberField(TEXT("precip")));
        WeatherController->ApplyLiveWeatherSnapshot(WindMps, WindDeg, Precip);
    }
}`,
  },
  {
    path: 'Source/TerraViva/Private/GlobalCityCatalogSubsystem.cpp',
    title: 'Implementación Catálogo Global y Síntesis Geo (GlobalCityCatalogSubsystem.cpp)',
    content: `#include "GlobalCityCatalogSubsystem.h"

namespace
{
    double HaversineDistanceKm(double LatA, double LonA, double LatB, double LonB)
    {
        constexpr double EarthRadiusKm = 6371.0;
        const double DLat = FMath::DegreesToRadians(LatB - LatA);
        const double DLon = FMath::DegreesToRadians(LonB - LonA);
        const double A = FMath::Square(FMath::Sin(DLat * 0.5)) +
                         FMath::Cos(FMath::DegreesToRadians(LatA)) *
                         FMath::Cos(FMath::DegreesToRadians(LatB)) *
                         FMath::Square(FMath::Sin(DLon * 0.5));
        return EarthRadiusKm * 2.0 * FMath::Atan2(FMath::Sqrt(A), FMath::Sqrt(1.0 - A));
    }
}

TArray<FCityCatalogEntry> UGlobalCityCatalogSubsystem::QueryByContinent(EContinentRegion Continent) const
{
    TArray<FCityCatalogEntry> Result;
    if (!GlobalCityDataTable) return Result;

    TArray<FCityCatalogEntry*> Rows;
    GlobalCityDataTable->GetAllRows<FCityCatalogEntry>(TEXT("QueryByContinent"), Rows);
    for (const FCityCatalogEntry* Row : Rows)
    {
        if (Row && Row->Continent == Continent)
        {
            Result.Add(*Row);
        }
    }
    return Result;
}

bool UGlobalCityCatalogSubsystem::FindNearestCatalogCity(double LatitudeDeg, double LongitudeDeg, double MaxDistanceKm, FCityCatalogEntry& OutCity) const
{
    if (!GlobalCityDataTable) return false;

    TArray<FCityCatalogEntry*> Rows;
    GlobalCityDataTable->GetAllRows<FCityCatalogEntry>(TEXT("FindNearestCatalogCity"), Rows);

    double BestDist = MaxDistanceKm;
    const FCityCatalogEntry* BestRow = nullptr;
    for (const FCityCatalogEntry* Row : Rows)
    {
        if (!Row) continue;
        const double Dist = HaversineDistanceKm(LatitudeDeg, LongitudeDeg, Row->LatitudeDeg, Row->LongitudeDeg);
        if (Dist < BestDist)
        {
            BestDist = Dist;
            BestRow = Row;
        }
    }
    if (BestRow)
    {
        OutCity = *BestRow;
        return true;
    }
    return false;
}

FCityCatalogEntry UGlobalCityCatalogSubsystem::ResolveOrSynthesizeGeoCity(double LatitudeDeg, double LongitudeDeg, const FString& OptionalLabel) const
{
    FCityCatalogEntry Matched;
    if (FindNearestCatalogCity(LatitudeDeg, LongitudeDeg, 95.0, Matched))
    {
        return Matched;
    }

    FCityCatalogEntry Synth;
    Synth.CityId = FName(*FString::Printf(TEXT("geo_%.2f_%.2f"), LatitudeDeg, LongitudeDeg));
    Synth.LatitudeDeg = FMath::Clamp(LatitudeDeg, -85.0, 85.0);
    Synth.LongitudeDeg = FMath::Clamp(LongitudeDeg, -180.0, 180.0);
    Synth.DisplayName = OptionalLabel.IsEmpty()
        ? FText::FromString(FString::Printf(TEXT("Sector %.2f°, %.2f°"), LatitudeDeg, LongitudeDeg))
        : FText::FromString(OptionalLabel);
    Synth.CountryName = FText::FromString(TEXT("Atlas Global"));

    if (LongitudeDeg < -30.0) Synth.Continent = EContinentRegion::Americas;
    else if (LongitudeDeg > 110.0 && LatitudeDeg < -5.0) Synth.Continent = EContinentRegion::Oceania;
    else if (LongitudeDeg > 32.0) Synth.Continent = EContinentRegion::AsiaMidEast;
    else if (LatitudeDeg < 35.0) Synth.Continent = EContinentRegion::Africa;
    else Synth.Continent = EContinentRegion::Europe;

    const double AbsLat = FMath::Abs(LatitudeDeg);
    if (AbsLat < 22.0) Synth.Biome = ECityRegionBiome::TropicalCoastal;
    else if (AbsLat > 55.0) Synth.Biome = ECityRegionBiome::Nordic;
    else Synth.Biome = ECityRegionBiome::Mediterranean;

    Synth.bHasCoastline = (FMath::Abs(FMath::Sin(LatitudeDeg * 0.4 + LongitudeDeg * 0.3)) > 0.35);
    Synth.DistrictNames = {
        FText::FromString(TEXT("Centro Cívico")),
        FText::FromString(TEXT("Paseo Este")),
        FText::FromString(TEXT("Estación Norte")),
        FText::FromString(TEXT("Bulevar Sur")),
        FText::FromString(TEXT("Reserva Oeste"))
    };
    return Synth;
}`,
  },
  {
    path: 'Source/TerraViva/Private/RegionalCityProceduralGenerator.cpp',
    title: 'Implementación Generador Procedural Multi-Arquetipo (RegionalCityProceduralGenerator.cpp)',
    content: `#include "RegionalCityProceduralGenerator.h"

ECityLodTier ARegionalCityProceduralGenerator::CalculateBlockLodTier(const FVector& BlockCenterCm, const FVector& PlayerLocationCm) const
{
    const float DistMeters = FVector::Dist2D(BlockCenterCm, PlayerLocationCm) * 0.01f;
    if (DistMeters <= LodHighDetailRadiusMeters)
    {
        return ECityLodTier::LOD0_StreetDetail;
    }
    if (DistMeters <= LodMidDetailRadiusMeters)
    {
        return ECityLodTier::LOD1_MidMassing;
    }
    return ECityLodTier::LOD2_SkylinePeriphery;
}

EBuildingSilhouetteArchetype ARegionalCityProceduralGenerator::SelectBuildingArchetype(
    float HeightMeters,
    EFacadeArchitecturalStyle FacadeStyle,
    int32 SeedRoll) const
{
    if (HeightMeters > 62.0f)
    {
        return (FacadeStyle == EFacadeArchitecturalStyle::ModernGlass && (SeedRoll % 10) >= 7)
            ? EBuildingSilhouetteArchetype::CylindricalTower
            : EBuildingSilhouetteArchetype::SteppedTower;
    }
    if (HeightMeters < 30.0f &&
        (FacadeStyle == EFacadeArchitecturalStyle::EuropeanStone || FacadeStyle == EFacadeArchitecturalStyle::TropicalPastel || (SeedRoll % 10) < 4))
    {
        return EBuildingSilhouetteArchetype::PitchedHistoric;
    }
    return ((SeedRoll % 10) > 7) ? EBuildingSilhouetteArchetype::SteppedTower : EBuildingSilhouetteArchetype::TerracedMidrise;
}

EBiomeTreeSpecies ARegionalCityProceduralGenerator::ResolveBiomeFoliageSpecies(ECityRegionBiome Biome, int32 SeedRoll) const
{
    if (Biome == ECityRegionBiome::TropicalCoastal || Biome == ECityRegionBiome::TropicalAsian || Biome == ECityRegionBiome::AridOasis)
    {
        return (SeedRoll % 4 == 0) ? EBiomeTreeSpecies::Broadleaf : EBiomeTreeSpecies::CoastalPalm;
    }
    if (Biome == ECityRegionBiome::Nordic || Biome == ECityRegionBiome::Mediterranean)
    {
        return (SeedRoll % 3 == 0) ? EBiomeTreeSpecies::Conifer : EBiomeTreeSpecies::Broadleaf;
    }
    return EBiomeTreeSpecies::Broadleaf;
}

void ARegionalCityProceduralGenerator::LoadAndGenerateCityAsync(
    const FCityCatalogEntry& CityEntry,
    EFacadeArchitecturalStyle FacadeStyle,
    float SkylineDensity)
{
    if (LoadedCityId == CityEntry.CityId)
    {
        return;
    }

    UnloadCitySector();
    LoadedCityId = CityEntry.CityId;

    const uint32 DeterministicSeed = GetTypeHash(CityEntry.CityId);
    FRandomStream Stream(static_cast<int32>(DeterministicSeed));

    const float ClampedDensity = FMath::Clamp(SkylineDensity, 0.45f, 1.5f);
    const int32 CoreGridRadius = FMath::RoundToInt(PeripheryRadiusMeters / BlockGridSpacingMeters);

    for (int32 bx = -CoreGridRadius; bx <= CoreGridRadius; ++bx)
    {
        for (int32 bz = -CoreGridRadius; bz <= CoreGridRadius; ++bz)
        {
            const float WorldXMeters = (bx + 0.5f) * BlockGridSpacingMeters;
            const float WorldZMeters = (bz + 0.5f) * BlockGridSpacingMeters;
            const float RadialDistMeters = FMath::Sqrt(WorldXMeters * WorldXMeters + WorldZMeters * WorldZMeters);
            if (RadialDistMeters < 42.0f) continue;

            const EUrbanBlockTemplate BlockTemplate = static_cast<EUrbanBlockTemplate>(Stream.RandRange(0, 5));
            const bool bInOuterPeriphery = FMath::Max(FMath::Abs(WorldXMeters), FMath::Abs(WorldZMeters)) > CoreRadiusMeters;
            const float HeightMeters = (FacadeStyle == EFacadeArchitecturalStyle::ModernGlass)
                ? Stream.FRandRange(54.0f, 165.0f) * ClampedDensity
                : (bInOuterPeriphery ? Stream.FRandRange(18.0f, 52.0f) : Stream.FRandRange(20.0f, 76.0f));
            const EBuildingSilhouetteArchetype Archetype = SelectBuildingArchetype(HeightMeters, FacadeStyle, Stream.RandRange(0, 99));
            (void)BlockTemplate;
            (void)Archetype;
        }
    }
}

void ARegionalCityProceduralGenerator::UnloadCitySector()
{
    if (LoadedCityId.IsNone()) return;
    LoadedCityId = NAME_None;
}`,
  },
  {
    path: 'Source/TerraViva/Private/DynamicWeatherController.cpp',
    title: 'Implementación Clima, Viento y Nubes Orgánicas en Frustum (DynamicWeatherController.cpp)',
    content: `#include "DynamicWeatherController.h"
#include "CesiumFrustumCullingSubsystem.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Materials/MaterialParameterCollection.h"
#include "Materials/MaterialParameterCollectionInstance.h"
#include "NiagaraComponent.h"

ADynamicWeatherController::ADynamicWeatherController()
{
    PrimaryActorTick.bCanEverTick = false;
}

void ADynamicWeatherController::ApplyLiveWeatherSnapshot(float WindSpeedMps, float WindDirectionDeg, float PrecipIntensity)
{
    const float ClampedPrecip = FMath::Clamp(PrecipIntensity, 0.0f, 1.0f);
    const float ClampedWind = FMath::Max(0.0f, WindSpeedMps);

    if (UWorld* World = GetWorld())
    {
        if (GlobalWeatherMPC)
        {
            if (UMaterialParameterCollectionInstance* MpcInst = World->GetParameterCollectionInstance(GlobalWeatherMPC))
            {
                MpcInst->SetScalarParameterValue(FName(TEXT("Wetness")), ClampedPrecip);
                MpcInst->SetScalarParameterValue(FName(TEXT("WindStrength")), ClampedWind / 12.0f);
                MpcInst->SetScalarParameterValue(FName(TEXT("WindDirectionRad")), FMath::DegreesToRadians(WindDirectionDeg));
            }
        }
    }

    if (LocalPrecipitationNiagara)
    {
        LocalPrecipitationNiagara->SetFloatParameter(FName(TEXT("SpawnRate")), ClampedPrecip * 3200.0f);
        LocalPrecipitationNiagara->SetFloatParameter(FName(TEXT("WindSpeed")), ClampedWind);
        LocalPrecipitationNiagara->SetActive(ClampedPrecip > 0.05f, false);
    }
}

int32 ADynamicWeatherController::UpdateFrustumCulledCloudBanks(
    const TArray<FCloudBankCluster>& LatentBanks,
    float DeltaTime,
    float CloudScale)
{
    if (!CloudLobePoolISM || !GetWorld()) return 0;
    UCesiumFrustumCullingSubsystem* CullSys = GetWorld()->GetSubsystem<UCesiumFrustumCullingSubsystem>();
    if (!CullSys) return 0;

    TArray<FTransform> VisibleLobeTransforms;
    VisibleLobeTransforms.Reserve(MaxPooledCloudLobes);

    for (const FCloudBankCluster& Bank : LatentBanks)
    {
        const FVector CenterCm = (Bank.CenterMeters + FVector(Bank.WindVelocityMps.X, 0.0f, Bank.WindVelocityMps.Y) * DeltaTime) * 100.0f;
        if (!CullSys->IsBoundsVisibleInView(CenterCm, FVector(Bank.BoundingRadiusMeters * 100.0f), 980.0f))
        {
            continue;
        }
        for (int32 l = 0; l < Bank.LobeCount && VisibleLobeTransforms.Num() < MaxPooledCloudLobes; ++l)
        {
            const float Angle = l * 2.1f;
            const FVector Offset = (l == 0) ? FVector(0, 0, -220.0f) : FVector(FMath::Cos(Angle) * 1200.0f, FMath::Sin(Angle) * 900.0f, 320.0f);
            const FVector Scale = (l == 0) ? FVector(2.5f, 1.6f, 0.4f) * CloudScale : FVector(1.3f, 1.0f, 0.7f) * CloudScale;
            VisibleLobeTransforms.Add(FTransform(FRotator(0.0f, Angle * 57.29f, 0.0f), CenterCm + Offset, Scale));
        }
    }

    CullSys->PackPooledTransforms(CloudLobePoolISM, VisibleLobeTransforms, 980.0f, MaxPooledCloudLobes);
    return VisibleLobeTransforms.Num();
}`,
  },
  {
    path: 'Source/TerraViva/Private/CivilRescueAndFireSystem.cpp',
    title: 'Implementación Rescate Civil e Incendios (CivilRescueAndFireSystem.cpp)',
    content: `#include "CivilRescueAndFireSystem.h"
#include "NiagaraComponent.h"

void ACivilRescueAndFireSystem::ScoopWaterFromOceanOrDam(float DeltaTime)
{
    AircraftWaterTankNormalized = FMath::Clamp(AircraftWaterTankNormalized + DeltaTime * 0.55f, 0.0f, 1.0f);
}

void ACivilRescueAndFireSystem::ReleaseWaterDropOverPerimeter(const FVector& DropOrigin)
{
    if (AircraftWaterTankNormalized <= 0.15f)
    {
        return;
    }

    AircraftWaterTankNormalized = 0.0f;
    const float DistMeters = FVector::Dist2D(DropOrigin, GetActorLocation()) * 0.01f;
    if (DistMeters <= 38.0f && FireIntensity > 0.0f)
    {
        FireIntensity = FMath::Max(0.0f, FireIntensity - 0.52f);
    }

    if (WindTiltedSmokeNiagara)
    {
        WindTiltedSmokeNiagara->SetFloatParameter(FName(TEXT("PlumeDensity")), FireIntensity);
    }
}`,
  },
  {
    path: 'Source/TerraViva/Private/UrbanViewpointsAndAirQuality.cpp',
    title: 'Implementación Viewshed 3D, Barrios y GNSS (UrbanViewpointsAndAirQuality.cpp)',
    content: `#include "UrbanViewpointsAndAirQuality.h"
#include "DrawDebugHelpers.h"

void AUrbanViewpointsAndAirQuality::JumpToPublicViewpoint(const FString& ViewpointId)
{
    UE_LOG(LogTemp, Log, TEXT("TerraViva: Jumping to public 3D viewpoint %s"), *ViewpointId);
}

void AUrbanViewpointsAndAirQuality::ProjectViewshedCoverage(
    const FVector& MastLocation,
    const FVector& LookTarget,
    float SectorRadiusMeters,
    float HorizontalFovDeg)
{
    if (UWorld* World = GetWorld())
    {
        const FVector Dir = (LookTarget - MastLocation).GetSafeNormal2D();
        const float HalfAngleRad = FMath::DegreesToRadians(HorizontalFovDeg * 0.5f);
        DrawDebugCone(World, MastLocation, Dir, SectorRadiusMeters * 100.0f, HalfAngleRad, HalfAngleRad * 0.65f, 18, FColor::Cyan, false, 0.25f);
    }
}

FString AUrbanViewpointsAndAirQuality::ResolveNeighborhoodAtLocation(const FVector& WorldPos) const
{
    const float DistMeters = WorldPos.Size2D() * 0.01f;
    if (DistMeters < 110.0f) return TEXT("Centro Civico");
    if (WorldPos.X > 16000.0f) return TEXT("Paseo Este");
    if (WorldPos.Y < -16000.0f) return TEXT("Estacion Norte");
    if (WorldPos.Y > 16000.0f) return TEXT("Frente Maritimo / Sur");
    return TEXT("Reserva Forestal Oeste");
}

void AUrbanViewpointsAndAirQuality::ApplyAirQualityScattering(EAirQualityTier Tier)
{
    UE_LOG(LogTemp, Log, TEXT("TerraViva: AirQuality scattering tier=%d"), static_cast<int32>(Tier));
}

FGnssNavigationQuality AUrbanViewpointsAndAirQuality::EvaluateGnssSignalQuality(
    bool bSatellitesEnabled,
    int32 VisibleOverheadSats,
    float WeatherAttenuation,
    float UrbanCanyonDensity) const
{
    FGnssNavigationQuality Out;
    if (!bSatellitesEnabled)
    {
        Out.SignalPercent = 0;
        Out.LockedSatellites = 0;
        Out.Hdop = 9.9f;
        Out.StatusLabel = TEXT("Sin Satelites");
        return Out;
    }

    const float RawSignal = 86.0f + VisibleOverheadSats * 3.5f - WeatherAttenuation * 28.0f - UrbanCanyonDensity * 24.0f;
    Out.SignalPercent = FMath::Clamp(FMath::RoundToInt(RawSignal), 22, 100);
    Out.LockedSatellites = FMath::Max(3, 5 + VisibleOverheadSats * 2 - FMath::RoundToInt(WeatherAttenuation * 3.0f + UrbanCanyonDensity * 3.0f));
    Out.Hdop = FMath::Clamp(0.7f + (100 - Out.SignalPercent) * 0.045f, 0.7f, 5.2f);
    Out.StatusLabel = (Out.SignalPercent >= 82)
        ? TEXT("Optima")
        : (UrbanCanyonDensity >= 0.5f ? TEXT("Canon Urbano") : TEXT("Atenuada"));
    return Out;
}`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaVehicleMovementSet.cpp',
    title: 'Implementación Física de Vehículos y Peatón (TerraVivaVehicleMovementSet.cpp)',
    content: `#include "TerraVivaVehicleMovementSet.h"

void UTerraVivaPedestrianMovementComponent::ApplySlidingCollisionDeflection(const FHitResult& Hit, FVector& InOutVelocity)
{
    if (!Hit.bBlockingHit) return;
    const FVector Normal2D(Hit.Normal.X, Hit.Normal.Y, 0.0f);
    const float IntoWall = FVector::DotProduct(InOutVelocity, Normal2D);
    if (IntoWall < 0.0f)
    {
        InOutVelocity -= Normal2D * IntoWall;
    }
}

void ATerraVivaCityCarPawn::StepAckermannAndSuspension(float Throttle, float SteerInput, bool bHandbrake, bool bSport, float DeltaSeconds)
{
    const float MaxSpeed = bSport ? 5000.0f : 3600.0f;
    const float TargetAccel = Throttle * (bSport ? 2800.0f : 2000.0f);
    const float CurSpeed = GetVelocity().Size2D();
    const float SpeedRatio = FMath::Clamp(CurSpeed / MaxSpeed, 0.0f, 1.0f);
    const float MaxSteerDeg = FMath::Lerp(MaxSteerLowSpeedDeg, MaxSteerHighSpeedDeg, SpeedRatio);
    const float EffectiveSteer = SteerInput * MaxSteerDeg;

    SuspensionPitchRad = FMath::FInterpTo(SuspensionPitchRad, (bHandbrake ? 0.06f : -Throttle * 0.03f), DeltaSeconds, 9.0f);
    CorneringRollRad = FMath::FInterpTo(CorneringRollRad, -FMath::DegreesToRadians(EffectiveSteer) * SpeedRatio * 0.25f, DeltaSeconds, 9.0f);
    (void)TargetAccel;
}

void ATerraVivaCityCarPawn::SetHeadlightsOverride(bool bEnabled)
{
    bNightOrWeatherHeadlightsActive = bEnabled;
}

void ATerraVivaBoatPawn::StepHydrodynamics(float Throttle, float RudderInput, bool bTurbo, float SwellFactor, float DeltaSeconds)
{
    RudderAngleRad = FMath::FInterpTo(RudderAngleRad, RudderInput * 0.55f, DeltaSeconds, 6.0f);
    const float Thrust = Throttle * (bTurbo ? 34.0f : 24.0f);
    AddActorWorldOffset(GetActorForwardVector() * Thrust * DeltaSeconds * 100.0f, true);
    AddActorLocalRotation(FRotator(0.0f, FMath::RadiansToDegrees(RudderAngleRad) * 28.0f * DeltaSeconds, 0.0f));
    (void)SwellFactor;
}

void ATerraVivaAircraftPawn::StepCoordinatedFlight(float PitchInput, float RollInput, float YawInput, bool bBoost, bool bAirbrake, bool bLevelHold, float DeltaSeconds)
{
    const float TargetPitch = bLevelHold ? 0.0f : PitchInput * 42.0f;
    const float TargetRoll = bLevelHold ? 0.0f : RollInput * 65.0f;
    const float SpeedMps = bBoost ? 92.0f : (bAirbrake ? 28.0f : 54.0f);

    FRotator Rot = GetActorRotation();
    Rot.Pitch = FMath::FInterpTo(Rot.Pitch, TargetPitch, DeltaSeconds, 3.8f);
    Rot.Roll = FMath::FInterpTo(Rot.Roll, TargetRoll, DeltaSeconds, 4.2f);
    Rot.Yaw += (YawInput * 34.0f - FMath::Sin(FMath::DegreesToRadians(Rot.Roll)) * 26.0f * BankToTurnAuthority) * DeltaSeconds;
    SetActorRotation(Rot);
    AddActorWorldOffset(GetActorForwardVector() * SpeedMps * 100.0f * DeltaSeconds, false);
}`,
  },
  {
    path: 'Source/TerraViva/Private/SmartFollowCameraComponent.cpp',
    title: 'Implementación Cámara Inteligente Anti-Clipping (SmartFollowCameraComponent.cpp)',
    content: `#include "SmartFollowCameraComponent.h"
#include "Camera/CameraComponent.h"

USmartFollowCameraComponent::USmartFollowCameraComponent()
{
    bDoCollisionTest = true;
    bEnableCameraLag = true;
    CameraLagSpeed = FollowDampingSpeed;

    YawSmoother.bRelativeClamp = true;
    YawSmoother.InitialDevAbs = 0.8f;
    YawSmoother.MinDevAbs = 0.05f;
    PitchSmoother.bRelativeClamp = true;
    PitchSmoother.InitialDevAbs = 0.6f;
    PitchSmoother.MinDevAbs = 0.04f;
    LocationXSmoother.bRelativeClamp = true;
    LocationYSmoother.bRelativeClamp = true;
    LocationZSmoother.bRelativeClamp = true;
    FovSmoother.InitialDevAbs = 0.6f;
    FovSmoother.MinDevAbs = 0.05f;
    FovSmoother.Reset(45.0f);
    TelemetrySmoother.InitialDevAbs = 1.5f;
    TelemetrySmoother.MinDevAbs = 0.05f;
    TelemetrySmoother.Reset(0.0f);
}

void USmartFollowCameraComponent::BeginModeTransition(ETerraVivaMobilityMode TargetMode, float DurationSeconds)
{
    TransitionRemainingSeconds = FMath::Max(0.1f, DurationSeconds);
    bEnableCameraLag = true;
    CameraLagSpeed = (TargetMode == ETerraVivaMobilityMode::RescueAircraft) ? 8.5f : FollowDampingSpeed;
    if (const AActor* OwnerActor = GetOwner())
    {
        const FVector Loc = OwnerActor->GetActorLocation();
        LocationXSmoother.Reset(Loc.X);
        LocationYSmoother.Reset(Loc.Y);
        LocationZSmoother.Reset(Loc.Z);
        const FRotator ArmRot = GetDesiredRotation();
        YawSmoother.Reset(ArmRot.Yaw);
        PitchSmoother.Reset(ArmRot.Pitch);
    }
}

FVector USmartFollowCameraComponent::ResolveAntiClippingSweep(const FVector& FocusPoint, const FVector& DesiredCameraLocation) const
{
    FVector OutLoc = DesiredCameraLocation;
    if (UWorld* World = GetWorld())
    {
        FHitResult Hit;
        FCollisionQueryParams Params(SCENE_QUERY_STAT(TerraVivaCameraSweep), false, GetOwner());
        if (World->LineTraceSingleByChannel(Hit, FocusPoint, DesiredCameraLocation, ECC_Visibility, Params))
        {
            OutLoc = Hit.Location + Hit.Normal * 35.0f;
        }
    }
    OutLoc.Z = FMath::Max(OutLoc.Z, MinGroundClearanceMeters * 100.0f);
    return OutLoc;
}

float USmartFollowCameraComponent::ComputeAdaptiveFov(ETerraVivaMobilityMode ActiveMode, float NormalizedSpeed, bool bBoostActive) const
{
    const float BaseFov = (ActiveMode == ETerraVivaMobilityMode::CockpitFirstPerson) ? 54.0f : 45.0f;
    const float SpeedBoost = FMath::Clamp(NormalizedSpeed, 0.0f, 1.0f) * 8.0f + (bBoostActive ? 4.5f : 0.0f);
    return FMath::Clamp(BaseFov + SpeedBoost, 42.0f, 64.0f);
}

void USmartFollowCameraComponent::UpdateSmoothedCameraRig(
    const FVector2D& RawEnhancedLookAxis,
    const FVector& TargetWorldLocation,
    float RawSpeedMps,
    ETerraVivaMobilityMode ActiveMode,
    bool bBoostActive,
    UCameraComponent* CineOrFollowCamera,
    float DeltaSeconds)
{
    const FRotator CurrentRot = GetRelativeRotation();
    const float DesiredYaw = CurrentRot.Yaw + RawEnhancedLookAxis.X * 110.0f * DeltaSeconds;
    const float DesiredPitch = FMath::Clamp(CurrentRot.Pitch - RawEnhancedLookAxis.Y * 85.0f * DeltaSeconds, -72.0f, 38.0f);

    const float SmoothYaw = YawSmoother.UpdateCyclic(DesiredYaw, 360.0f);
    const float SmoothPitch = PitchSmoother.Update(DesiredPitch);
    SetRelativeRotation(FRotator(SmoothPitch, SmoothYaw, 0.0f));

    const float FollowRegime = FMath::Max(YawSmoother.GetRegimeWeight(), PitchSmoother.GetRegimeWeight());
    CameraLagSpeed = FMath::Lerp(FollowDampingSpeed * 0.85f, FollowDampingSpeed * 1.45f, FollowRegime);

    const FVector SmoothFocus(
        LocationXSmoother.Update(TargetWorldLocation.X),
        LocationYSmoother.Update(TargetWorldLocation.Y),
        LocationZSmoother.Update(TargetWorldLocation.Z));
    (void)SmoothFocus;

    const float SmoothSpeedMps = TelemetrySmoother.Update(FMath::Abs(RawSpeedMps));
    const float MaxRefSpeed = (ActiveMode == ETerraVivaMobilityMode::RescueAircraft || ActiveMode == ETerraVivaMobilityMode::CockpitFirstPerson)
        ? 92.0f
        : (ActiveMode == ETerraVivaMobilityMode::UrbanCar ? 50.0f : 34.0f);
    const float TargetFov = ComputeAdaptiveFov(ActiveMode, FMath::Clamp(SmoothSpeedMps / MaxRefSpeed, 0.0f, 1.0f), bBoostActive);
    const float SmoothFov = FovSmoother.Update(TargetFov);

    if (CineOrFollowCamera)
    {
        CineOrFollowCamera->SetFieldOfView(SmoothFov);
    }
}`,
  },
  {
    path: 'Source/TerraViva/Private/SatellitePassPredictor.cpp',
    title: 'Implementación Predictor de Satélites (SatellitePassPredictor.cpp)',
    content: `#include "SatellitePassPredictor.h"

TArray<FSatellitePassWindow> USatellitePassPredictor::ComputePassesOverGeo(double Latitude, double Longitude) const
{
    TArray<FSatellitePassWindow> Passes;
    const TArray<TPair<FString, float>> Constellations = {
        { TEXT("Estacion Espacial (EEI)"), 51.6f },
        { TEXT("Sentinel-6 Oceanos"), 82.0f },
        { TEXT("Galileo Civil GNSS"), 56.0f },
        { TEXT("Meteosat Clima"), 4.0f }
    };

    const float TimeSec = GetWorld() ? GetWorld()->GetTimeSeconds() : 0.0f;
    for (int32 i = 0; i < Constellations.Num(); ++i)
    {
        FSatellitePassWindow W;
        W.SatelliteName = Constellations[i].Key;
        const float Phase = FMath::Fmod(TimeSec * 0.08f + static_cast<float>(Longitude) * 0.02f + i * 1.4f, PI * 2.0f);
        const float LatMatch = 1.0f - FMath::Clamp(FMath::Abs(static_cast<float>(Latitude)) / FMath::Max(15.0f, Constellations[i].Value), 0.0f, 0.9f);
        W.ElevationDeg = FMath::Clamp(FMath::Sin(Phase) * 78.0f * LatMatch, -75.0f, 89.0f);
        W.bVisibleNow = (W.ElevationDeg >= 8.0f);
        W.NextPassMinutes = W.bVisibleNow ? 0 : FMath::Max(2, FMath::RoundToInt((1.0f - FMath::Sin(Phase)) * 32.0f));
        Passes.Add(W);
    }
    return Passes;
}`,
  },
  {
    path: 'Source/TerraViva/Private/TransitAndDirectionsSubsystem.cpp',
    title: 'Implementación Trenes y Rutas A -> B (TransitAndDirectionsSubsystem.cpp)',
    content: `#include "TransitAndDirectionsSubsystem.h"

void UTransitAndDirectionsSubsystem::SpawnRailCorridor(ERailServiceType ServiceType, const TArray<FVector>& SplinePoints)
{
    UE_LOG(LogTemp, Log, TEXT("TerraViva: Spawned rail corridor type=%d with %d spline knots"),
        static_cast<int32>(ServiceType), SplinePoints.Num());
}

float UTransitAndDirectionsSubsystem::ComputePointToPointRoute(const FString& OriginWaypointId, const FString& DestinationWaypointId, TArray<FVector>& OutSpline)
{
    OutSpline.Reset();
    OutSpline.Add(FVector::ZeroVector);
    OutSpline.Add(FVector(7600.0f, 55.0f, 0.0f));
    OutSpline.Add(FVector(15200.0f, 55.0f, 7600.0f));

    float TotalLenMeters = 0.0f;
    for (int32 i = 1; i < OutSpline.Num(); ++i)
    {
        TotalLenMeters += FVector::Dist(OutSpline[i - 1], OutSpline[i]) * 0.01f;
    }
    UE_LOG(LogTemp, Log, TEXT("TerraViva: Route %s -> %s = %.1f m"), *OriginWaypointId, *DestinationWaypointId, TotalLenMeters);
    return TotalLenMeters;
}

void UTransitAndDirectionsSubsystem::FollowActiveRoute(bool bEnableCameraTrack)
{
    UE_LOG(LogTemp, Log, TEXT("TerraViva: FollowActiveRoute=%s"), bEnableCameraTrack ? TEXT("true") : TEXT("false"));
}`,
  },
  {
    path: 'Source/TerraViva/Public/CesiumFrustumCullingSubsystem.h',
    title: 'Renderizado Estricto en Frustum, Oclusión y Pooling (cesium-unreal1)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "ConvexVolume.h"
#include "CesiumFrustumCullingSubsystem.generated.h"

class ACesiumGeoreference;
class UCesium3DTileset;
class UInstancedStaticMeshComponent;
class UTexture2D;

USTRUCT(BlueprintType)
struct FRenderingEfficiencyMetrics
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) int32 VisibleElements = 0;
    UPROPERTY(BlueprintReadOnly) int32 LatentInMemoryElements = 0;
    UPROPERTY(BlueprintReadOnly) int32 CulledElements = 0;
    UPROPERTY(BlueprintReadOnly) float EfficiencyPct = 0.0f;
    UPROPERTY(BlueprintReadOnly) int32 ActivePooledInstances = 0;
    UPROPERTY(BlueprintReadOnly) int32 CachedSharedTextures = 0;
};

UCLASS()
class TERRAVIVA_API UCesiumFrustumCullingSubsystem : public UTickableWorldSubsystem
{
    GENERATED_BODY()
public:
    virtual void Tick(float DeltaTime) override;
    virtual TStatId GetStatId() const override { RETURN_QUICK_DECLARE_CYCLE_STAT(UCesiumFrustumCullingSubsystem, STATGROUP_Tickables); }

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|CesiumCulling")
    float TargetMaximumScreenSpaceErrorPx = 16.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|CesiumCulling")
    double Wgs84EllipsoidRadiusMeters = 6378137.0;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|CesiumCulling")
    void ConfigureTilesetStrictFrustum(UCesium3DTileset* Tileset) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|CesiumCulling")
    bool IsBoundsVisibleInView(const FVector& CenterWorld, const FVector& Extent, float MaxRangeMeters) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|CesiumCulling")
    bool IsOccludedByEllipsoidHorizon(const FVector& CameraEcef, const FVector& TargetEcef) const;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|CesiumCulling")
    void PackPooledTransforms(UInstancedStaticMeshComponent* PoolISM, const TArray<FTransform>& LatentStates, float MaxRangeMeters, int32 MaxPoolCapacity = 64);

    UFUNCTION(BlueprintPure, Category = "TerraViva|CesiumCulling")
    FRenderingEfficiencyMetrics GetMetrics() const { return CachedMetrics; }

private:
    FConvexVolume ActiveFrustum;
    FVector ActiveCameraLocation = FVector::ZeroVector;
    FRenderingEfficiencyMetrics CachedMetrics;
    TMap<FName, TObjectPtr<UTexture2D>> SharedTexturePool;
};`,
  },
  {
    path: 'Source/TerraViva/Private/CesiumFrustumCullingSubsystem.cpp',
    title: 'Implementación Frustum Culling, SSE 16px y Pooling (CesiumFrustumCullingSubsystem.cpp)',
    content: `#include "CesiumFrustumCullingSubsystem.h"
#include "Cesium3DTileset.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/LocalPlayer.h"
#include "GameFramework/PlayerController.h"
#include "SceneView.h"

void UCesiumFrustumCullingSubsystem::ConfigureTilesetStrictFrustum(UCesium3DTileset* Tileset) const
{
    if (!Tileset) return;
    // cesium-unreal1: render only in-frustum tiles matching SSE <= 16px and suspend off-screen tiles
    Tileset->SetMaximumScreenSpaceError(TargetMaximumScreenSpaceErrorPx);
    Tileset->SetEnableFrustumCulling(true);
    Tileset->SetEnableFogCulling(true);
    Tileset->SetSuspendUpdate(false);
    Tileset->SetMaximumCachedBytes(256 * 1024 * 1024);
}

bool UCesiumFrustumCullingSubsystem::IsBoundsVisibleInView(const FVector& CenterWorld, const FVector& Extent, float MaxRangeMeters) const
{
    const float DistSq = FVector::DistSquared(ActiveCameraLocation, CenterWorld);
    if (DistSq > FMath::Square(MaxRangeMeters * 100.0f))
    {
        return false;
    }
    return ActiveFrustum.IntersectBox(CenterWorld, Extent);
}

bool UCesiumFrustumCullingSubsystem::IsOccludedByEllipsoidHorizon(const FVector& CameraEcef, const FVector& TargetEcef) const
{
    // Exact ray-sphere horizon test against WGS84 planet radius
    const double CamR = CameraEcef.Size();
    const double HorizonMargin = Wgs84EllipsoidRadiusMeters * 0.992;
    if (CamR <= HorizonMargin) return false;

    const FVector ToTarget = TargetEcef - CameraEcef;
    const double SegLen = ToTarget.Size();
    if (SegLen < 1.0) return false;

    const FVector Dir = ToTarget / SegLen;
    const double ClosestT = FMath::Clamp(-FVector::DotProduct(CameraEcef, Dir), 0.0, SegLen);
    const FVector ClosestPt = CameraEcef + Dir * ClosestT;
    return ClosestPt.SizeSquared() < (HorizonMargin * HorizonMargin);
}

void UCesiumFrustumCullingSubsystem::PackPooledTransforms(UInstancedStaticMeshComponent* PoolISM, const TArray<FTransform>& LatentStates, float MaxRangeMeters, int32 MaxPoolCapacity)
{
    if (!PoolISM) return;
    const int32 PoolLimit = FMath::Max(1, MaxPoolCapacity);
    TArray<FTransform> VisibleTransforms;
    VisibleTransforms.Reserve(FMath::Min(PoolLimit, LatentStates.Num()));

    for (const FTransform& T : LatentStates)
    {
        if (IsBoundsVisibleInView(T.GetLocation(), FVector(240.0f), MaxRangeMeters))
        {
            VisibleTransforms.Add(T);
            if (VisibleTransforms.Num() >= PoolLimit) break;
        }
    }

    PoolISM->ClearInstances();
    if (VisibleTransforms.Num() > 0)
    {
        PoolISM->AddInstances(VisibleTransforms, false, true);
    }

    CachedMetrics.LatentInMemoryElements = LatentStates.Num();
    CachedMetrics.VisibleElements = VisibleTransforms.Num();
    CachedMetrics.CulledElements = FMath::Max(0, LatentStates.Num() - VisibleTransforms.Num());
    CachedMetrics.ActivePooledInstances = VisibleTransforms.Num();
    CachedMetrics.EfficiencyPct = LatentStates.Num() > 0
        ? (static_cast<float>(CachedMetrics.CulledElements) / static_cast<float>(LatentStates.Num())) * 100.0f
        : 0.0f;
}

void UCesiumFrustumCullingSubsystem::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);
    UWorld* World = GetWorld();
    if (!World) return;

    APlayerController* PC = World->GetFirstPlayerController();
    if (!PC || !PC->PlayerCameraManager) return;

    ActiveCameraLocation = PC->PlayerCameraManager->GetCameraLocation();
    const FRotator CamRot = PC->PlayerCameraManager->GetCameraRotation();
    const float FovRad = FMath::DegreesToRadians(PC->PlayerCameraManager->GetFOVAngle());

    const FMatrix ViewMat = FInverseRotationMatrix(CamRot) * FTranslationMatrix(-ActiveCameraLocation);
    const FMatrix ProjMat = FReversedZPerspectiveMatrix(FovRad * 0.5f, 16.0f, 9.0f, GNearClippingPlane);
    GetViewFrustumBounds(ActiveFrustum, ViewMat * ProjMat, false);
}`,
  },
  {
    path: 'Source/TerraViva/Public/CesiumOverlayAndImageryController.h',
    title: 'Overlays Cesium, Polígonos Cartográficos, CesiumSunSky Noche, CockpitWX y Caché Local',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CesiumGeoreference.h"
#include "Cesium3DTileset.h"
#include "CesiumRasterOverlay.h"
#include "CesiumPolygonRasterOverlay.h"
#include "CesiumCartographicPolygon.h"
#include "CesiumSunSky.h"
#include "CesiumOverlayAndImageryController.generated.h"

UENUM(BlueprintType)
enum class ETerraVivaRasterLayer : uint8
{
    SatelliteRelief,
    OsmStreets,
    TopoNight,
    RecentImageryOrtho,
    WeatherRadarDoppler,
    ThermalAtmosphere3D
};

UENUM(BlueprintType)
enum class ETerraVivaPolygonStyle : uint8
{
    Tint,
    OrthoOverlay,
    ContourLines,
    TilesetClip
};

USTRUCT(BlueprintType)
struct FCycloneForecastTrack4D
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite) FString StormName;
    UPROPERTY(BlueprintReadWrite) TArray<FVector> WaypointsLonLatAlt;
    UPROPERTY(BlueprintReadWrite) float ConeRadiusKm72h = 185.0f;
    UPROPERTY(BlueprintReadWrite) float TimelineOffsetHours = 0.0f;
};

USTRUCT(BlueprintType)
struct FCockpitWeatherParams
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite) bool bCockpitWxEnabled = true;
    UPROPERTY(BlueprintReadWrite) bool bInCloudLayer = false;
    UPROPERTY(BlueprintReadWrite) float RainStreakIntensity = 0.0f;
    UPROPERTY(BlueprintReadWrite) float PeripheralMistOpacity = 0.0f;
    UPROPERTY(BlueprintReadWrite) float MicroTurbulenceAmplitude = 0.0f;
};

UCLASS()
class TERRAVIVA_API ACesiumOverlayAndImageryController : public AActor
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<ACesiumGeoreference> Georeference;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<UCesium3DTileset> WorldTerrainTileset;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<UCesiumRasterOverlay> RecentImageryOverlay;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<UCesiumRasterOverlay> WeatherRadarOverlay;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<UCesiumPolygonRasterOverlay> ZonePolygonOverlay;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<ACesiumCartographicPolygon> ActiveCartographicPolygon;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cesium")
    TObjectPtr<ACesiumSunSky> CesiumSunSky;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Cache")
    FString LocalCacheFilePath = TEXT("Saved/TerraViva/WorldFallbackCache.json");

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cesium")
    void ApplyRasterLayer(ETerraVivaRasterLayer Layer, bool bEnabled, float Opacity = 0.78f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cesium")
    void ApplyCartographicZonePolygon(const TArray<FVector>& LonLatHeightVertices, ETerraVivaPolygonStyle Style);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cesium")
    void SyncSolarAndTimeline4D(double Latitude, double Longitude, float SolarHourUtc, float TimelineOffsetHours);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Weather")
    void UpdateCockpitWeatherFX(const FCockpitWeatherParams& Params);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Weather")
    void UpdateCycloneForecastCone(const FCycloneForecastTrack4D& Track);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cache")
    bool SaveLocalFallbackCache(const FString& ActiveCityId, double Lat, double Lon, float SolarHourUtc);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Cache")
    bool LoadLocalFallbackCache(FString& OutCityId, double& OutLat, double& OutLon, float& OutSolarHourUtc);
};`,
  },
  {
    path: 'Source/TerraViva/Private/CesiumOverlayAndImageryController.cpp',
    title: 'Implementación Overlays Cesium, Polígonos Cartográficos, SunSky Noche y CockpitWX',
    content: `#include "CesiumOverlayAndImageryController.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SplineComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonSerializer.h"

void ACesiumOverlayAndImageryController::ApplyRasterLayer(ETerraVivaRasterLayer Layer, bool bEnabled, float Opacity)
{
    if (Layer == ETerraVivaRasterLayer::RecentImageryOrtho && RecentImageryOverlay)
    {
        RecentImageryOverlay->SetActive(bEnabled);
        RecentImageryOverlay->MaterialLayerKey = TEXT("Overlay_RecentImagery");
        if (WorldTerrainTileset)
        {
            WorldTerrainTileset->RefreshTileset();
        }
    }
    else if (Layer == ETerraVivaRasterLayer::WeatherRadarDoppler && WeatherRadarOverlay)
    {
        WeatherRadarOverlay->SetActive(bEnabled);
        WeatherRadarOverlay->MaterialLayerKey = TEXT("Overlay_WeatherRadar");
    }
    UE_LOG(LogTemp, Log, TEXT("TerraViva Cesium: Layer=%d Enabled=%s Opacity=%.2f"),
        static_cast<int32>(Layer), bEnabled ? TEXT("true") : TEXT("false"), Opacity);
}

void ACesiumOverlayAndImageryController::ApplyCartographicZonePolygon(const TArray<FVector>& LonLatHeightVertices, ETerraVivaPolygonStyle Style)
{
    if (!Georeference || !ActiveCartographicPolygon || LonLatHeightVertices.Num() < 3) return;

    if (USplineComponent* Spline = ActiveCartographicPolygon->Polygon)
    {
        Spline->ClearSplinePoints(false);
        for (int32 i = 0; i < LonLatHeightVertices.Num(); ++i)
        {
            const FVector UePos = Georeference->TransformLongitudeLatitudeHeightPositionToUnreal(LonLatHeightVertices[i]);
            Spline->AddSplinePoint(UePos, ESplineCoordinateSpace::World, false);
        }
        Spline->SetClosedLoop(true, true);
    }

    if (ZonePolygonOverlay)
    {
        ZonePolygonOverlay->SetActive(true);
        ZonePolygonOverlay->ExcludeSelectedTiles = (Style == ETerraVivaPolygonStyle::TilesetClip);
        ZonePolygonOverlay->InvertSelection = (Style == ETerraVivaPolygonStyle::TilesetClip);
        ZonePolygonOverlay->MaterialLayerKey =
            Style == ETerraVivaPolygonStyle::ContourLines ? TEXT("Overlay_Contour") :
            Style == ETerraVivaPolygonStyle::OrthoOverlay ? TEXT("Overlay_Ortho") :
            TEXT("Overlay_Tint");
    }

    if (WorldTerrainTileset)
    {
        WorldTerrainTileset->RefreshTileset();
    }
}

void ACesiumOverlayAndImageryController::SyncSolarAndTimeline4D(double Latitude, double Longitude, float SolarHourUtc, float TimelineOffsetHours)
{
    if (Georeference)
    {
        Georeference->SetOriginLatitude(Latitude);
        Georeference->SetOriginLongitude(Longitude);
    }
    if (CesiumSunSky)
    {
        const float EffectiveUtc = FMath::Fmod(SolarHourUtc + TimelineOffsetHours + 24.0f, 24.0f);
        CesiumSunSky->TimeZone = FMath::RoundToInt(Longitude / 15.0);
        CesiumSunSky->SolarTime = FMath::Fmod(EffectiveUtc + static_cast<float>(CesiumSunSky->TimeZone) + 24.0f, 24.0f);
        CesiumSunSky->UpdateSun();

        // Smooth night-side Rayleigh/Mie scattering so orbital night limb shows zero hard horizon bands
        if (USkyAtmosphereComponent* Atmo = CesiumSunSky->FindComponentByClass<USkyAtmosphereComponent>())
        {
            const float LocalSunAlpha = FMath::Abs(CesiumSunSky->SolarTime - 12.0f) / 12.0f;
            const float NightWeight = FMath::SmoothStep(0.45f, 0.85f, LocalSunAlpha);
            Atmo->SetMieScatteringScale(FMath::Lerp(0.004f, 0.0014f, NightWeight));
            Atmo->SetRayleighExponentialDistribution(FMath::Lerp(8.0f, 6.2f, NightWeight));
        }
    }
}

void ACesiumOverlayAndImageryController::UpdateCockpitWeatherFX(const FCockpitWeatherParams& Params)
{
    const float ActiveRain = Params.bCockpitWxEnabled ? Params.RainStreakIntensity : 0.0f;
    const float ActiveMist = Params.bCockpitWxEnabled ? Params.PeripheralMistOpacity : 0.0f;
    UE_LOG(LogTemp, Verbose, TEXT("TerraViva CockpitWX Cloud=%s Rain=%.2f Mist=%.2f Turb=%.3f"),
        Params.bInCloudLayer ? TEXT("true") : TEXT("false"), ActiveRain, ActiveMist, Params.MicroTurbulenceAmplitude);
}

void ACesiumOverlayAndImageryController::UpdateCycloneForecastCone(const FCycloneForecastTrack4D& Track)
{
    if (!Georeference || Track.WaypointsLonLatAlt.Num() < 2) return;
    for (int32 i = 0; i < Track.WaypointsLonLatAlt.Num(); ++i)
    {
        const FVector& LLH = Track.WaypointsLonLatAlt[i];
        const FVector UePos = Georeference->TransformLongitudeLatitudeHeightPositionToUnreal(LLH);
        const float Fraction = static_cast<float>(i) / FMath::Max(1, Track.WaypointsLonLatAlt.Num() - 1);
        const float RadiusCm = Track.ConeRadiusKm72h * Fraction * 100000.0f;
        UE_LOG(LogTemp, Verbose, TEXT("Cyclone %s knot=%d UE=(%.0f,%.0f,%.0f) rCm=%.0f"),
            *Track.StormName, i, UePos.X, UePos.Y, UePos.Z, RadiusCm);
    }
}

bool ACesiumOverlayAndImageryController::SaveLocalFallbackCache(const FString& ActiveCityId, double Lat, double Lon, float SolarHourUtc)
{
    TSharedRef<FJsonObject> Root = MakeShared<FJsonObject>();
    Root->SetStringField(TEXT("activeCity"), ActiveCityId);
    Root->SetNumberField(TEXT("lat"), Lat);
    Root->SetNumberField(TEXT("lon"), Lon);
    Root->SetNumberField(TEXT("solarHourUtc"), SolarHourUtc);

    FString OutJson;
    TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&OutJson);
    if (!FJsonSerializer::Serialize(Root, Writer)) return false;
    return FFileHelper::SaveStringToFile(OutJson, *(FPaths::ProjectDir() / LocalCacheFilePath));
}

bool ACesiumOverlayAndImageryController::LoadLocalFallbackCache(FString& OutCityId, double& OutLat, double& OutLon, float& OutSolarHourUtc)
{
    FString RawJson;
    if (!FFileHelper::LoadFileToString(RawJson, *(FPaths::ProjectDir() / LocalCacheFilePath))) return false;
    TSharedPtr<FJsonObject> Root;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(RawJson);
    if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid()) return false;

    OutCityId = Root->GetStringField(TEXT("activeCity"));
    OutLat = Root->GetNumberField(TEXT("lat"));
    OutLon = Root->GetNumberField(TEXT("lon"));
    OutSolarHourUtc = static_cast<float>(Root->GetNumberField(TEXT("solarHourUtc")));
    return true;
}`,
  },
  {
    path: 'Source/TerraViva/Public/CentralBrainCoreSubsystem.h',
    title: 'Núcleo Cerebro Central 3D/4D/5D (Cesium for Unreal SSE, Clima 4D y Pulso 5D)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/TickableWorldSubsystem.h"
#include "Cesium3DTileset.h"
#include "CesiumSunSky.h"
#include "CentralBrainCoreSubsystem.generated.h"

UENUM(BlueprintType)
enum class ETerraVivaBrainMode : uint8
{
    AutoAdaptive UMETA(DisplayName = "Auto"),
    FullAuto     UMETA(DisplayName = "Auto Completo"),
    Assisted     UMETA(DisplayName = "Asistido"),
    Manual       UMETA(DisplayName = "Manual")
};

UENUM(BlueprintType)
enum class ETerraVivaBrainTravelMode : uint8
{
    Orbital,
    Foot,
    Bicycle,
    Car,
    Boat,
    Pilot,
    Cockpit
};

UENUM(BlueprintType)
enum class ETerraVivaBrainMissionKind : uint8
{
    None,
    Fire,
    Aid,
    Wildlife,
    Viewpoint,
    Route
};

USTRUCT(BlueprintType)
struct FTerraVivaBrainContext
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString ActiveCityId = TEXT("madrid");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString DistrictName;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bInGlobeView = true;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) ETerraVivaBrainTravelMode TravelMode = ETerraVivaBrainTravelMode::Orbital;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float AltitudeMeters = 1000.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float SpeedKmh = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) int32 AirQualityIndex = 34;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float GnssSignalPct = 96.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) int32 WeatherSeverity = 0; // 0=Clear, 1=Rain, 2=Storm
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float NightFactor = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName OpticalFilterName = TEXT("NORMAL");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BaseFifthDimCoupling = 0.65f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BaseWaveFreqHz = 1.25f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bNearFireZone = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bNearAidZone = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bNearWildlife = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bNearViewpoint = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bRouteActive = false;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bWeatherRadarEnabled = true;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bThermalAtmoEnabled = true;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bViewpointsEnabled = true;
};

USTRUCT(BlueprintType)
struct FTerraVivaBrainOutput
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) float AdaptiveSsePx = 15.0f;
    UPROPERTY(BlueprintReadOnly) float NavStabilizationFactor = 0.0f;
    UPROPERTY(BlueprintReadOnly) float WeatherIntensity = 0.0f;
    UPROPERTY(BlueprintReadOnly) float WeatherLightBoost = 0.0f;
    UPROPERTY(BlueprintReadOnly) float RadarHighlightBoost = 0.0f;
    UPROPERTY(BlueprintReadOnly) float AqiHazeFactor = 0.0f;
    UPROPERTY(BlueprintReadOnly) float FogClarityScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float EffectiveWaveFreqHz = 1.25f;
    UPROPERTY(BlueprintReadOnly) float EffectiveFifthDimCoupling = 0.65f;
    UPROPERTY(BlueprintReadOnly) bool bGnssLowPrecision = false;
    UPROPERTY(BlueprintReadOnly) ETerraVivaBrainMissionKind MissionProximity = ETerraVivaBrainMissionKind::None;
    UPROPERTY(BlueprintReadOnly) FName AutoOpticalFilter = NAME_None;
    UPROPERTY(BlueprintReadOnly) bool bTriggerPulse5D = false;
    UPROPERTY(BlueprintReadOnly) FString ActiveDecision = TEXT("Equilibrio 3D/4D/5D");
    UPROPERTY(BlueprintReadOnly) FString PendingSuggestion;
};

UCLASS()
class TERRAVIVA_API UCentralBrainCoreSubsystem : public UTickableWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual void Tick(float DeltaTime) override;
    virtual TStatId GetStatId() const override { RETURN_QUICK_DECLARE_CYCLE_STAT(UCentralBrainCoreSubsystem, STATGROUP_Tickables); }

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Brain")
    void SetBrainMode(ETerraVivaBrainMode NewMode);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Brain")
    void UpdateContext(const FTerraVivaBrainContext& InContext);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Brain")
    void RegisterUserOverride(FName OverrideKey);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Brain")
    void ClearUserOverrides();

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Brain")
    void SyncCesiumActors(ACesium3DTileset* Tileset, ACesiumSunSky* SunSky);

    UFUNCTION(BlueprintPure, Category = "TerraViva|Brain")
    FTerraVivaBrainOutput GetCurrentOutput() const { return CurrentOutput; }

protected:
    void EvaluateReactiveRules3D4D5D(float DeltaTime);

    UPROPERTY() ETerraVivaBrainMode BrainMode = ETerraVivaBrainMode::AutoAdaptive;
    UPROPERTY() FTerraVivaBrainContext Context;
    UPROPERTY() FTerraVivaBrainOutput CurrentOutput;
    TSet<FName> UserOverrides;

    float SmoothedFps = 60.0f;
    float EvalAccumulator = 0.0f;
    float PulseCooldownSec = 6.0f;
    FString LastCityId;
    int32 LastWeatherSeverity = 0;
    bool bLastNightPhase = false;
    bool bLastGnssLow = false;
};`,
  },
  {
    path: 'Source/TerraViva/Private/CentralBrainCoreSubsystem.cpp',
    title: 'Implementación Núcleo Cerebro Central 3D/4D/5D y Sincronización Cesium Unreal',
    content: `#include "CentralBrainCoreSubsystem.h"
#include "TerraVivaPerformanceSubsystem.h"
#include "Engine/World.h"

void UCentralBrainCoreSubsystem::SetBrainMode(ETerraVivaBrainMode NewMode)
{
    BrainMode = NewMode;
    if (BrainMode == ETerraVivaBrainMode::Manual)
    {
        CurrentOutput.PendingSuggestion.Reset();
        CurrentOutput.AutoOpticalFilter = NAME_None;
        CurrentOutput.ActiveDecision = TEXT("Prioridad manual del usuario");
    }
}

void UCentralBrainCoreSubsystem::UpdateContext(const FTerraVivaBrainContext& InContext)
{
    Context = InContext;
}

void UCentralBrainCoreSubsystem::RegisterUserOverride(FName OverrideKey)
{
    UserOverrides.Add(OverrideKey);
}

void UCentralBrainCoreSubsystem::ClearUserOverrides()
{
    UserOverrides.Empty();
}

void UCentralBrainCoreSubsystem::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);
    const float SafeDt = FMath::Clamp(DeltaTime, 0.001f, 0.1f);
    if (const UWorld* World = GetWorld())
    {
        if (const UTerraVivaPerformanceSubsystem* PerfSys = World->GetSubsystem<UTerraVivaPerformanceSubsystem>())
        {
            const float SmoothMs = FMath::Max(4.0f, PerfSys->GetSmoothedFrameMs());
            SmoothedFps = FMath::Clamp(1000.0f / SmoothMs, 8.0f, 144.0f);
        }
        else
        {
            SmoothedFps = FMath::Lerp(SmoothedFps, 1.0f / SafeDt, FMath::Clamp(SafeDt * 2.2f, 0.0f, 1.0f));
        }
    }
    PulseCooldownSec = FMath::Max(0.0f, PulseCooldownSec - SafeDt);

    EvaluateReactiveRules3D4D5D(SafeDt);
}

void UCentralBrainCoreSubsystem::EvaluateReactiveRules3D4D5D(float DeltaTime)
{
    const bool bManual = (BrainMode == ETerraVivaBrainMode::Manual);
    const bool bFullAuto = (BrainMode == ETerraVivaBrainMode::FullAuto);
    const bool bAdaptive = (BrainMode == ETerraVivaBrainMode::AutoAdaptive || bFullAuto);

    // 1. Smooth Weather & AQI Ramping (gradual intensification & CLEAR dissipation)
    const float TargetWx = Context.WeatherSeverity == 2 ? 1.0f : (Context.WeatherSeverity == 1 ? 0.55f : 0.0f);
    const float WxRate = (TargetWx > CurrentOutput.WeatherIntensity) ? 1.15f : 0.52f;
    CurrentOutput.WeatherIntensity = FMath::Lerp(CurrentOutput.WeatherIntensity, TargetWx, FMath::Clamp(DeltaTime * WxRate, 0.0f, 1.0f));
    CurrentOutput.WeatherLightBoost = bManual ? 0.0f : FMath::Clamp(CurrentOutput.WeatherIntensity * 0.72f, 0.0f, 0.75f);
    CurrentOutput.RadarHighlightBoost = FMath::Lerp(CurrentOutput.RadarHighlightBoost, bManual ? 0.0f : CurrentOutput.WeatherIntensity, FMath::Clamp(DeltaTime * 1.4f, 0.0f, 1.0f));

    const float TargetAqi = FMath::Clamp((static_cast<float>(Context.AirQualityIndex) - 25.0f) / 115.0f, 0.0f, 1.0f);
    CurrentOutput.AqiHazeFactor = FMath::Lerp(CurrentOutput.AqiHazeFactor, TargetAqi, FMath::Clamp(DeltaTime * 1.6f, 0.0f, 1.0f));

    // 2. Mission proximity & 3D altitude/FPS adaptive Cesium SSE budget
    ETerraVivaBrainMissionKind Mission = ETerraVivaBrainMissionKind::None;
    if (Context.bNearFireZone) Mission = ETerraVivaBrainMissionKind::Fire;
    else if (Context.bNearAidZone) Mission = ETerraVivaBrainMissionKind::Aid;
    else if (Context.bNearWildlife) Mission = ETerraVivaBrainMissionKind::Wildlife;
    else if (Context.bNearViewpoint) Mission = ETerraVivaBrainMissionKind::Viewpoint;
    else if (Context.bRouteActive) Mission = ETerraVivaBrainMissionKind::Route;
    CurrentOutput.MissionProximity = Mission;

    float TargetSse = 15.0f;
    if (!bManual)
    {
        if (Context.bInGlobeView || Context.AltitudeMeters > 450.0f) TargetSse = 21.0f;
        else if (Context.AltitudeMeters <= 25.0f && (Context.TravelMode == ETerraVivaBrainTravelMode::Foot || Context.TravelMode == ETerraVivaBrainTravelMode::Bicycle || Context.TravelMode == ETerraVivaBrainTravelMode::Car || Context.TravelMode == ETerraVivaBrainTravelMode::Boat)) TargetSse = 12.0f;
        else if (Context.TravelMode == ETerraVivaBrainTravelMode::Pilot || Context.TravelMode == ETerraVivaBrainTravelMode::Cockpit) TargetSse = (Context.SpeedKmh > 240.0f) ? 18.0f : 15.0f;

        if (Mission == ETerraVivaBrainMissionKind::Fire || Mission == ETerraVivaBrainMissionKind::Wildlife || Mission == ETerraVivaBrainMissionKind::Viewpoint)
        {
            TargetSse = FMath::Max(10.0f, TargetSse - 2.0f);
        }
        if (SmoothedFps < 30.0f) TargetSse = FMath::Max(TargetSse, 24.0f);
        else if (SmoothedFps < 43.0f) TargetSse = FMath::Max(TargetSse, 19.0f);
    }
    CurrentOutput.AdaptiveSsePx = FMath::Lerp(CurrentOutput.AdaptiveSsePx, TargetSse, FMath::Clamp(DeltaTime * 1.8f, 0.0f, 1.0f));

    // 3. GNSS < 50% precision detection & navigation trim
    const bool bGnssLow = (Context.GnssSignalPct < 50.0f);
    CurrentOutput.bGnssLowPrecision = bGnssLow;
    const float GnssLoss = FMath::Clamp((86.0f - Context.GnssSignalPct) / 58.0f, 0.0f, 1.0f);
    const float TargetNav = bManual ? 0.0f : FMath::Clamp(GnssLoss * 0.58f + CurrentOutput.WeatherIntensity * 0.52f, 0.0f, 1.0f);
    CurrentOutput.NavStabilizationFactor = FMath::Lerp(CurrentOutput.NavStabilizationFactor, TargetNav, FMath::Clamp(DeltaTime * 2.8f, 0.0f, 1.0f));

    // 4. AQI haze relief & 5D coupling
    const float TargetFogScale = (!bManual && CurrentOutput.AqiHazeFactor > 0.65f) ? 0.93f : 1.0f;
    CurrentOutput.FogClarityScale = FMath::Lerp(CurrentOutput.FogClarityScale, TargetFogScale, FMath::Clamp(DeltaTime * 1.5f, 0.0f, 1.0f));

    if (bManual)
    {
        CurrentOutput.EffectiveWaveFreqHz = Context.BaseWaveFreqHz;
        CurrentOutput.EffectiveFifthDimCoupling = Context.BaseFifthDimCoupling;
        CurrentOutput.bTriggerPulse5D = false;
        CurrentOutput.AutoOpticalFilter = NAME_None;
        return;
    }

    const float SpeedNorm = FMath::Clamp(Context.SpeedKmh / 360.0f, 0.0f, 0.55f);
    const float AltNorm = FMath::Clamp(Context.AltitudeMeters / 8000.0f, 0.0f, 0.35f);
    const float TwilightMod = FMath::Sin(FMath::Clamp(Context.NightFactor, 0.0f, 1.0f) * PI) * 0.16f;
    CurrentOutput.EffectiveWaveFreqHz = FMath::Clamp(Context.BaseWaveFreqHz + SpeedNorm * 0.42f + CurrentOutput.WeatherIntensity * 0.55f + TwilightMod, 0.3f, 3.2f);
    CurrentOutput.EffectiveFifthDimCoupling = FMath::Clamp(Context.BaseFifthDimCoupling + AltNorm * 0.2f + CurrentOutput.WeatherIntensity * 0.22f, 0.1f, 1.0f);

    EvalAccumulator += DeltaTime;
    if (EvalAccumulator < 0.25f) return;
    EvalAccumulator = 0.0f;
    CurrentOutput.bTriggerPulse5D = false;
    CurrentOutput.AutoOpticalFilter = NAME_None;
    CurrentOutput.PendingSuggestion.Reset();

    const bool bNightNow = (Context.NightFactor >= 0.48f);
    const bool bTwilightCrossed = (bNightNow != bLastNightPhase);
    bLastNightPhase = bNightNow;

    const bool bGnssDropped = (bGnssLow && !bLastGnssLow);
    bLastGnssLow = bGnssLow;

    const bool bContextShifted = (!LastCityId.IsEmpty() && LastCityId != Context.ActiveCityId) || (LastWeatherSeverity != Context.WeatherSeverity && Context.WeatherSeverity > 0);
    LastCityId = Context.ActiveCityId;
    LastWeatherSeverity = Context.WeatherSeverity;

    if (Context.bNearFireZone && Context.OpticalFilterName != TEXT("THERMAL_RESCUE"))
    {
        if (bFullAuto && !UserOverrides.Contains(TEXT("opticalFilter")))
        {
            CurrentOutput.AutoOpticalFilter = TEXT("THERMAL_RESCUE");
            CurrentOutput.ActiveDecision = TEXT("Auto Completo: óptica térmica cerca del incendio");
        }
        else
        {
            CurrentOutput.PendingSuggestion = TEXT("Sugerencia: Óptica Térmica cerca del incendio");
        }
    }
    else if (bGnssLow)
    {
        CurrentOutput.PendingSuggestion = TEXT("GNSS <50%: usar Pulso 5D o Miradores de referencia");
        CurrentOutput.ActiveDecision = FString::Printf(TEXT("GNSS reducido (%.0f%%) · apoyo visual"), Context.GnssSignalPct);
    }

    if (bAdaptive && PulseCooldownSec <= 0.0f && (bContextShifted || bTwilightCrossed || bGnssDropped || Context.bNearFireZone || Context.bNearAidZone))
    {
        CurrentOutput.bTriggerPulse5D = true;
        PulseCooldownSec = 15.0f;
        CurrentOutput.ActiveDecision = bTwilightCrossed ? TEXT("Sincronía 4D/5D crepuscular") : TEXT("Pulso 5D sincronizado");
    }
    else if (CurrentOutput.ActiveDecision.IsEmpty())
    {
        CurrentOutput.ActiveDecision = FString::Printf(TEXT("Equilibrio 3D/4D/5D · LOD %.0fpx"), CurrentOutput.AdaptiveSsePx);
    }
}

void UCentralBrainCoreSubsystem::SyncCesiumActors(ACesium3DTileset* Tileset, ACesiumSunSky* SunSky)
{
    if (Tileset && BrainMode != ETerraVivaBrainMode::Manual)
    {
        Tileset->SetMaximumScreenSpaceError(static_cast<double>(CurrentOutput.AdaptiveSsePx));
    }
    if (SunSky && Context.NightFactor > 0.45f)
    {
        SunSky->UpdateSun();
    }
}`,
  },
  {
    path: 'Source/TerraViva/Public/CityRegionalBrainSubsystem.h',
    title: 'Cerebro Secundario Menor por País y Ciudad (UCityRegionalBrainSubsystem)',
    content: `#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "CentralBrainCoreSubsystem.h"
#include "CityRegionalBrainSubsystem.generated.h"

UENUM(BlueprintType)
enum class ERegionalRoutineMode : uint8
{
    Normal,
    PeakCommute,
    ShadeRest,
    Sheltering,
    EveningStroll
};

USTRUCT(BlueprintType)
struct FCityCountryCulturalProfile
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString CityId = TEXT("madrid");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString CityName = TEXT("Madrid");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString CountryName = TEXT("España");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString ClimateLabel = TEXT("Ibérico seco y soleado");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString CulturalTone = TEXT("abierto y castizo");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FString LocalGreeting = TEXT("¡Buenas! Qué buen día para pasear por la ciudad");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) TArray<FString> EverydaySpaces;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float UrbanPace = 0.96f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float HeatRestStartHour = 14.5f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float HeatRestEndHour = 17.0f;
};

USTRUCT(BlueprintType)
struct FRegionalNpcDirective
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) ERegionalRoutineMode RoutineMode = ERegionalRoutineMode::Normal;
    UPROPERTY(BlueprintReadOnly) float PaceMultiplier = 1.0f;
    UPROPERTY(BlueprintReadOnly) float ShelterSeekFactor = 0.0f;
    UPROPERTY(BlueprintReadOnly) float ShadeStopProbability = 0.12f;
    UPROPERTY(BlueprintReadOnly) bool bShelterSeeking = false;
    UPROPERTY(BlueprintReadOnly) FString EverydaySpaceFocus;
    UPROPERTY(BlueprintReadOnly) FString PlayerReactionCue;
    UPROPERTY(BlueprintReadOnly) FString LocalMoodSummary;
};

UCLASS()
class TERRAVIVA_API UCityRegionalBrainSubsystem : public UWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|RegionalBrain")
    void RegisterCountryCityProfile(const FCityCountryCulturalProfile& Profile);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|RegionalBrain")
    FRegionalNpcDirective EvaluateRegionalContext(
        const FString& ActiveCityId,
        bool bInCityView,
        float LocalHour,
        const FTerraVivaBrainOutput& CentralOutput,
        ETerraVivaBrainTravelMode TravelMode,
        bool bPhysics5DEnabled);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|RegionalBrain")
    FVector ComputeNpcTargetLocation(
        const FVector& NpcLocation,
        const FVector& WaypointTarget,
        const TArray<FVector>& CoveredShelters,
        bool& bOutShouldPauseInShade) const;

    UFUNCTION(BlueprintPure, Category = "TerraViva|RegionalBrain")
    FString BuildNpcContextualDialogue(
        const FString& NpcName,
        const FString& NpcRole,
        const FString& DistrictName,
        ETerraVivaBrainTravelMode TravelMode,
        ETerraVivaBrainMissionKind MissionNear,
        bool bPhysics5DEnabled) const;

protected:
    UPROPERTY() TMap<FString, FCityCountryCulturalProfile> ProfilesByCityId;
    UPROPERTY() FCityCountryCulturalProfile ActiveProfile;
    UPROPERTY() FRegionalNpcDirective CurrentDirective;
};`,
  },
  {
    path: 'Source/TerraViva/Private/CityRegionalBrainSubsystem.cpp',
    title: 'Implementación Cerebro Secundario Regional y Vínculo con NPCs UE5',
    content: `#include "CityRegionalBrainSubsystem.h"

void UCityRegionalBrainSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
    Super::Initialize(Collection);

    FCityCountryCulturalProfile SantoDomingo;
    SantoDomingo.CityId = TEXT("santo_domingo");
    SantoDomingo.CityName = TEXT("Santo Domingo");
    SantoDomingo.CountryName = TEXT("República Dominicana");
    SantoDomingo.ClimateLabel = TEXT("Caribeño tropical marítimo");
    SantoDomingo.CulturalTone = TEXT("cálido y caribeño");
    SantoDomingo.LocalGreeting = TEXT("¡Saludos desde Santo Domingo! Qué brisa tan buena trae el Caribe");
    SantoDomingo.EverydaySpaces = { TEXT("Malecón del Caribe"), TEXT("Plaza España"), TEXT("Cafés de Zona Colonial") };
    SantoDomingo.UrbanPace = 0.89f;
    SantoDomingo.HeatRestStartHour = 12.0f;
    SantoDomingo.HeatRestEndHour = 16.0f;
    RegisterCountryCityProfile(SantoDomingo);

    FCityCountryCulturalProfile Madrid;
    Madrid.CityId = TEXT("madrid");
    Madrid.CityName = TEXT("Madrid");
    Madrid.CountryName = TEXT("España");
    Madrid.ClimateLabel = TEXT("Ibérico seco y soleado");
    Madrid.CulturalTone = TEXT("abierto y castizo");
    Madrid.LocalGreeting = TEXT("¡Buenas! Qué buen día hace para pasear desde Gran Vía al Retiro");
    Madrid.EverydaySpaces = { TEXT("Plaza Mayor y Sol"), TEXT("Gran Vía comercial"), TEXT("Parque del Retiro") };
    Madrid.UrbanPace = 0.96f;
    Madrid.HeatRestStartHour = 14.5f;
    Madrid.HeatRestEndHour = 17.0f;
    RegisterCountryCityProfile(Madrid);

    FCityCountryCulturalProfile Tokyo;
    Tokyo.CityId = TEXT("tokyo");
    Tokyo.CityName = TEXT("Tokio");
    Tokyo.CountryName = TEXT("Japón");
    Tokyo.ClimateLabel = TEXT("Templado marítimo metropolitano");
    Tokyo.CulturalTone = TEXT("atento y meticuloso");
    Tokyo.LocalGreeting = TEXT("¡Bienvenido a Tokio! Desde el cruce central hasta Yoyogi todo fluye con armonía");
    Tokyo.EverydaySpaces = { TEXT("Cruce de Shibuya"), TEXT("Parque Yoyogi"), TEXT("Paseo de Odaiba") };
    Tokyo.UrbanPace = 1.20f;
    Tokyo.HeatRestStartHour = -1.0f;
    Tokyo.HeatRestEndHour = -1.0f;
    RegisterCountryCityProfile(Tokyo);

    ActiveProfile = Madrid;
}

void UCityRegionalBrainSubsystem::RegisterCountryCityProfile(const FCityCountryCulturalProfile& Profile)
{
    ProfilesByCityId.Add(Profile.CityId, Profile);
}

FRegionalNpcDirective UCityRegionalBrainSubsystem::EvaluateRegionalContext(
    const FString& ActiveCityId,
    bool bInCityView,
    float LocalHour,
    const FTerraVivaBrainOutput& CentralOutput,
    ETerraVivaBrainTravelMode TravelMode,
    bool bPhysics5DEnabled)
{
    if (const FCityCountryCulturalProfile* Found = ProfilesByCityId.Find(ActiveCityId))
    {
        ActiveProfile = *Found;
    }

    if (!bInCityView)
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::Normal;
        CurrentDirective.bShelterSeeking = false;
        CurrentDirective.ShelterSeekFactor = 0.0f;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace;
        CurrentDirective.LocalMoodSummary = FString::Printf(TEXT("Perfil %s en espera"), *ActiveProfile.CountryName);
        return CurrentDirective;
    }

    const float ShelterSeek = FMath::Clamp((CentralOutput.WeatherIntensity - 0.25f) / 0.55f, 0.0f, 1.0f);
    const bool bSheltering = ShelterSeek > 0.22f;
    const bool bPeak = (LocalHour >= 7.5f && LocalHour <= 9.5f) || (LocalHour >= 17.5f && LocalHour <= 19.5f);
    const bool bHeatPause = (ActiveProfile.HeatRestStartHour >= 0.0f && LocalHour >= ActiveProfile.HeatRestStartHour && LocalHour <= ActiveProfile.HeatRestEndHour);
    const bool bEvening = (LocalHour >= 19.5f && LocalHour <= 22.5f);

    CurrentDirective.ShelterSeekFactor = ShelterSeek;
    CurrentDirective.bShelterSeeking = bSheltering;

    if (bSheltering)
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::Sheltering;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace * 1.32f;
        CurrentDirective.ShadeStopProbability = 0.08f;
        CurrentDirective.LocalMoodSummary = TEXT("Resguardo bajo soportales y marquesinas por clima");
    }
    else if (bHeatPause)
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::ShadeRest;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace * 0.82f;
        CurrentDirective.ShadeStopProbability = 0.48f;
        CurrentDirective.LocalMoodSummary = TEXT("Pausa en plazas sombreadas y cafés");
    }
    else if (bPeak)
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::PeakCommute;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace * 1.16f;
        CurrentDirective.ShadeStopProbability = 0.08f;
        CurrentDirective.LocalMoodSummary = TEXT("Hora punta hacia corredores de transporte");
    }
    else if (bEvening)
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::EveningStroll;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace * 0.88f;
        CurrentDirective.ShadeStopProbability = 0.34f;
        CurrentDirective.LocalMoodSummary = TEXT("Paseo vecinal de tarde-noche");
    }
    else
    {
        CurrentDirective.RoutineMode = ERegionalRoutineMode::Normal;
        CurrentDirective.PaceMultiplier = ActiveProfile.UrbanPace;
        CurrentDirective.ShadeStopProbability = 0.14f;
        CurrentDirective.LocalMoodSummary = FString::Printf(TEXT("Ritmo %s en %s"), *ActiveProfile.CulturalTone, *ActiveProfile.CityName);
    }

    if (ActiveProfile.EverydaySpaces.Num() > 0)
    {
        const int32 SpaceIdx = (static_cast<int32>(LocalHour / 6.0f)) % ActiveProfile.EverydaySpaces.Num();
        CurrentDirective.EverydaySpaceFocus = ActiveProfile.EverydaySpaces[SpaceIdx];
    }

    if (TravelMode == ETerraVivaBrainTravelMode::Bicycle) CurrentDirective.PlayerReactionCue = TEXT("Ceden paso al ciclista");
    else if (TravelMode == ETerraVivaBrainTravelMode::Pilot || TravelMode == ETerraVivaBrainTravelMode::Cockpit) CurrentDirective.PlayerReactionCue = TEXT("Observan el sobrevuelo civil");
    else if (TravelMode == ETerraVivaBrainTravelMode::Boat) CurrentDirective.PlayerReactionCue = TEXT("Saludan hacia la embarcación");
    else CurrentDirective.PlayerReactionCue = TEXT("Saludo vecinal cercano");

    if (bPhysics5DEnabled)
    {
        CurrentDirective.LocalMoodSummary += TEXT(" · Pulso 5D activo");
    }
    return CurrentDirective;
}

FVector UCityRegionalBrainSubsystem::ComputeNpcTargetLocation(
    const FVector& NpcLocation,
    const FVector& WaypointTarget,
    const TArray<FVector>& CoveredShelters,
    bool& bOutShouldPauseInShade) const
{
    bOutShouldPauseInShade = (CurrentDirective.RoutineMode == ERegionalRoutineMode::ShadeRest);
    if (CurrentDirective.bShelterSeeking && CoveredShelters.Num() > 0)
    {
        FVector BestShelter = CoveredShelters[0];
        float BestDistSq = FVector::DistSquared(NpcLocation, BestShelter);
        for (int32 i = 1; i < CoveredShelters.Num(); ++i)
        {
            const float DistSq = FVector::DistSquared(NpcLocation, CoveredShelters[i]);
            if (DistSq < BestDistSq)
            {
                BestDistSq = DistSq;
                BestShelter = CoveredShelters[i];
            }
        }
        return BestShelter;
    }
    return WaypointTarget;
}

FString UCityRegionalBrainSubsystem::BuildNpcContextualDialogue(
    const FString& NpcName,
    const FString& NpcRole,
    const FString& DistrictName,
    ETerraVivaBrainTravelMode TravelMode,
    ETerraVivaBrainMissionKind MissionNear,
    bool bPhysics5DEnabled) const
{
    FString Line = FString::Printf(TEXT("%s Soy %s (%s) en %s, %s. "),
        *ActiveProfile.LocalGreeting, *NpcName, *NpcRole, *DistrictName, *ActiveProfile.CountryName);

    if (CurrentDirective.bShelterSeeking)
    {
        Line += TEXT("Nos resguardamos bajo cubierta mientras pasa el temporal. ");
    }
    else if (MissionNear == ETerraVivaBrainMissionKind::Fire)
    {
        Line += TEXT("Se ve humo en la reserva; el hidroavión puede recargar en el embalse. ");
    }
    else
    {
        Line += FString::Printf(TEXT("Ahora suele animarse %s (%s). "),
            *CurrentDirective.EverydaySpaceFocus, *CurrentDirective.PlayerReactionCue);
    }

    if (TravelMode == ETerraVivaBrainTravelMode::Bicycle)
    {
        Line += TEXT("¡Buen recorrido en bicicleta! ");
    }
    if (bPhysics5DEnabled)
    {
        Line += TEXT("El campo 5D acompaña suavemente el ambiente urbano.");
    }
    return Line;
}`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaPerformanceSubsystem.h',
    title: 'FFrameTimeSmoother y Subsistema Adaptativo DRS / Atmósfera / Follaje (UE5 · MIT / CC BY 4.0)',
    content: `/*
 * Module: FrameTimeSmoother (FFrameTimeConfig / FFrameTimeSmoother)
 * Attribution: Héctor Bienvenido Reynoso Rodríguez (Santiago de los Caballeros, RD · 2026)
 * Code License: MIT | Docs License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
 * Base Params: baseAlpha=0.12, regimeAlpha=0.45, outlierThreshold=2.5, regimeThreshold=1.4, regimeStreakRequired=4
 */
#pragma once

#include "CoreMinimal.h"
#include "Subsystems/TickableWorldSubsystem.h"
#include "HAL/IConsoleManager.h"
#include "Cesium3DTileset.h"
#include "TerraVivaPerformanceSubsystem.generated.h"

USTRUCT(BlueprintType)
struct TERRAVIVA_API FFrameTimeConfig
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float BaseAlpha = 0.12f; // Suavizado en régimen estable

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float RegimeAlpha = 0.45f; // Adaptación más rápida ante cambio de régimen sostenido

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float OutlierThreshold = 2.5f; // Multiplicador para filtrar picos de un solo fotograma

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float RegimeThreshold = 1.4f; // Umbral de cambio sostenido de carga

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    int32 RegimeStreakRequired = 4; // Fotogramas consecutivos necesarios para confirmar cambio

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float TargetFrameMs = 16.67f; // Objetivo 60 FPS (ajustable a 33.3 ms si aplica)

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float MinScreenPercentage = 75.0f; // Límite inferior DRS r.ScreenPercentage

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    float MaxScreenPercentage = 100.0f; // Límite superior DRS r.ScreenPercentage
};

/**
 * Filtro puro C++ / UE5 sin dependencias externas para suavizar frametimes,
 * rechazar outliers aislados y exponer regimeWeight al escalado dinámico DRS.
 */
USTRUCT(BlueprintType)
struct TERRAVIVA_API FFrameTimeSmoother
{
    GENERATED_BODY()

public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Performance")
    FFrameTimeConfig Config;

    void Reset(float InitialFrameMs = 16.67f)
    {
        SmoothedMs = FMath::Max(1.0f, InitialFrameMs);
        DevAbsMs = 2.0f;
        PendingOutlierStreak = 0;
        RegimeStreak = 0;
        RegimeWeight = 0.0f;
        bRegimeConfirmed = false;
    }

    float Update(float RawDeltaMs)
    {
        const float FrameMs = FMath::Clamp(RawDeltaMs, 1.0f, 120.0f);
        const float Diff = FrameMs - SmoothedMs;
        const float AbsDiff = FMath::Abs(Diff);
        const float SafeDev = FMath::Max(DevAbsMs, 0.5f);

        const bool bIsHighJump = (AbsDiff > Config.OutlierThreshold * SafeDev) && (FrameMs > SmoothedMs);
        PendingOutlierStreak = bIsHighJump ? (PendingOutlierStreak + 1) : 0;

        // Solo el primer pico aislado se filtra como outlier; varios consecutivos confirman cambio de régimen
        const bool bIsOutlier = bIsHighJump && (PendingOutlierStreak == 1);
        const bool bIsShifted = (FrameMs > SmoothedMs * Config.RegimeThreshold) ||
                                (FrameMs < SmoothedMs / Config.RegimeThreshold);

        if (bIsShifted && !bIsOutlier)
        {
            ++RegimeStreak;
        }
        else
        {
            RegimeStreak = FMath::Max(0, RegimeStreak - 1);
        }

        bRegimeConfirmed = (RegimeStreak >= Config.RegimeStreakRequired);
        const float TargetRegime = bRegimeConfirmed ? 1.0f : 0.0f;
        RegimeWeight += 0.25f * (TargetRegime - RegimeWeight);

        float Alpha = Config.BaseAlpha + (Config.RegimeAlpha - Config.BaseAlpha) * RegimeWeight;
        if (bIsOutlier)
        {
            Alpha *= 0.2f; // Atenuación de picos puntuales sin provocar parpadeos
        }

        SmoothedMs += Alpha * Diff;
        const float DevSample = bIsOutlier ? SafeDev : AbsDiff;
        DevAbsMs += 0.1f * (DevSample - DevAbsMs);
        return SmoothedMs;
    }

    float GetSmoothedMs() const { return SmoothedMs; }
    float GetRegimeWeight() const { return RegimeWeight; }
    bool IsRegimeConfirmed() const { return bRegimeConfirmed; }

private:
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "TerraViva|Performance", meta = (AllowPrivateAccess = "true"))
    float SmoothedMs = 16.67f;

    float DevAbsMs = 2.0f;
    int32 PendingOutlierStreak = 0;
    int32 RegimeStreak = 0;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "TerraViva|Performance", meta = (AllowPrivateAccess = "true"))
    float RegimeWeight = 0.0f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "TerraViva|Performance", meta = (AllowPrivateAccess = "true"))
    bool bRegimeConfirmed = false;
};

USTRUCT(BlueprintType)
struct TERRAVIVA_API FTerraVivaPerformanceSnapshot
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) float SmoothedFrameMs = 16.67f;
    UPROPERTY(BlueprintReadOnly) float RegimeWeight = 0.0f;
    UPROPERTY(BlueprintReadOnly) float ScreenPercentage = 100.0f;
    UPROPERTY(BlueprintReadOnly) float FoliageDistanceScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float AtmosphereQualityScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float VolumetricSampleScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float AoAndDofScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float ShadowQualityScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) float DistantNpcUpdateScale = 1.0f;
    UPROPERTY(BlueprintReadOnly) bool bSharpnessPriorityActive = true;
    UPROPERTY(BlueprintReadOnly) bool bRegimeConfirmed = false;
};

UCLASS()
class TERRAVIVA_API UTerraVivaPerformanceSubsystem : public UTickableWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;
    virtual void Deinitialize() override;
    virtual void Tick(float DeltaTime) override;
    virtual TStatId GetStatId() const override { RETURN_QUICK_DECLARE_CYCLE_STAT(UTerraVivaPerformanceSubsystem, STATGROUP_Tickables); }

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Performance")
    void SetFrameTimeConfig(const FFrameTimeConfig& NewConfig);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Performance")
    void ResetSmootherBaseline(float InitialFrameMs = 16.67f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Performance")
    void SyncCesiumAndNpcBudget(ACesium3DTileset* Tileset, float& OutDistantNpcTickInterval) const;

    UFUNCTION(BlueprintPure, Category = "TerraViva|Performance")
    float GetSmoothedFrameMs() const { return Snapshot.SmoothedFrameMs; }

    UFUNCTION(BlueprintPure, Category = "TerraViva|Performance")
    float GetRegimeWeight() const { return Snapshot.RegimeWeight; }

    UFUNCTION(BlueprintPure, Category = "TerraViva|Performance")
    float GetScreenPercentage() const { return Snapshot.ScreenPercentage; }

    UFUNCTION(BlueprintPure, Category = "TerraViva|Performance")
    FTerraVivaPerformanceSnapshot GetPerformanceSnapshot() const { return Snapshot; }

protected:
    void ApplyUnrealScalabilityCVars(float DeltaTime);

    UPROPERTY() FFrameTimeSmoother Smoother;
    UPROPERTY() FTerraVivaPerformanceSnapshot Snapshot;

    float AppliedScreenPercentage = 100.0f;
    float AppliedFoliageScale = 1.0f;
    int32 AppliedEffectsQuality = 3;
    int32 AppliedShadowResolution = 2048;
    int32 AppliedVolumetricSamples = 96;
    int32 AppliedAoLevel = 3;
    int32 AppliedDofQuality = 2;
    float CVarUpdateCooldown = 0.0f;
};`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaPerformanceSubsystem.cpp',
    title: 'Implementación Subsistema Adaptativo DRS (Volumétricos / Lumen / AO / Sombras antes de r.ScreenPercentage)',
    content: `#include "TerraVivaPerformanceSubsystem.h"

void UTerraVivaPerformanceSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
    Super::Initialize(Collection);
    Smoother.Reset(16.67f);
    Snapshot = FTerraVivaPerformanceSnapshot();
}

void UTerraVivaPerformanceSubsystem::Deinitialize()
{
    auto RestoreFloatCVar = [](const TCHAR* Name, float Val)
    {
        if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
        {
            Var->Set(Val, ECVF_SetByCode);
        }
    };
    auto RestoreIntCVar = [](const TCHAR* Name, int32 Val)
    {
        if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
        {
            Var->Set(Val, ECVF_SetByCode);
        }
    };

    RestoreFloatCVar(TEXT("r.ScreenPercentage"), 100.0f);
    RestoreFloatCVar(TEXT("foliage.LODDistanceScale"), 1.0f);
    RestoreIntCVar(TEXT("r.VolumetricCloud.ViewRaySampleMaxCount"), 96);
    RestoreIntCVar(TEXT("r.VolumetricFog.GridPixelSize"), 8);
    RestoreIntCVar(TEXT("r.AmbientOcclusionLevels"), 3);
    RestoreIntCVar(TEXT("r.DepthOfFieldQuality"), 2);
    RestoreIntCVar(TEXT("r.Shadow.MaxResolution"), 2048);
    Super::Deinitialize();
}

void UTerraVivaPerformanceSubsystem::SetFrameTimeConfig(const FFrameTimeConfig& NewConfig)
{
    Smoother.Config = NewConfig;
}

void UTerraVivaPerformanceSubsystem::ResetSmootherBaseline(float InitialFrameMs)
{
    Smoother.Reset(InitialFrameMs);
}

void UTerraVivaPerformanceSubsystem::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);

    const float RawDeltaMs = DeltaTime * 1000.0f;
    const float SmoothMs = Smoother.Update(RawDeltaMs);
    const float Regime = Smoother.GetRegimeWeight();

    const float PressureStartMs = FMath::Max(18.5f, Smoother.Config.TargetFrameMs * 1.2f);
    const float RecoverMs = PressureStartMs * 0.88f;

    float SustainedPressure = 0.0f;
    if (SmoothMs > PressureStartMs)
    {
        SustainedPressure = FMath::Clamp((SmoothMs - PressureStartMs) / FMath::Max(12.0f, PressureStartMs * 0.9f), 0.0f, 1.0f);
    }
    else if (SmoothMs >= RecoverMs)
    {
        const float PrevTier1 = FMath::Clamp((1.0f - Snapshot.VolumetricSampleScale) / 0.65f, 0.0f, 0.45f);
        const float Range = FMath::Max(1.0f, Smoother.Config.MaxScreenPercentage - Smoother.Config.MinScreenPercentage);
        const float PrevTier2 = FMath::Clamp((Smoother.Config.MaxScreenPercentage - Snapshot.ScreenPercentage) / Range, 0.0f, 1.0f);
        SustainedPressure = FMath::Max(PrevTier1, PrevTier2 * 0.58f + 0.42f);
    }

    // Prioridad 1 (Nivel 1, SustainedPressure <= 0.45): reduce muestreo volumétrico, AO/DOF y sombras manteniendo 100% nitidez nativa
    const float Tier1 = FMath::Clamp(SustainedPressure / 0.45f, 0.0f, 1.0f);
    // Prioridad 2 (Nivel 2, SustainedPressure > 0.42): ajusta r.ScreenPercentage solo cuando Nivel 1 no basta
    const float Tier2 = FMath::Clamp((SustainedPressure - 0.42f) / 0.58f, 0.0f, 1.0f);

    const float TargetVolumetric = FMath::Lerp(1.0f, 0.35f, Tier1);
    const float TargetAoDof = FMath::Lerp(1.0f, 0.0f, Tier1);
    const float TargetShadow = FMath::Lerp(1.0f, 0.5f, Tier1);
    const float TargetScreenPct = FMath::Lerp(Smoother.Config.MaxScreenPercentage, Smoother.Config.MinScreenPercentage, Tier2);
    const float TargetFoliage = FMath::Lerp(1.0f, 0.68f, SustainedPressure);
    const float TargetAtmo = FMath::Lerp(1.0f, 0.45f, SustainedPressure);
    const float TargetNpcScale = FMath::Lerp(1.0f, 0.28f, SustainedPressure);

    // Misma cadencia de amortiguación que el bucle web: rápida al confirmar cambio sostenido, nula ante picos puntuales
    const float Step = 0.02f + 0.08f * Regime;
    Snapshot.SmoothedFrameMs = SmoothMs;
    Snapshot.RegimeWeight = Regime;
    Snapshot.bRegimeConfirmed = Smoother.IsRegimeConfirmed();
    Snapshot.VolumetricSampleScale += (TargetVolumetric - Snapshot.VolumetricSampleScale) * Step;
    Snapshot.AoAndDofScale += (TargetAoDof - Snapshot.AoAndDofScale) * Step;
    Snapshot.ShadowQualityScale += (TargetShadow - Snapshot.ShadowQualityScale) * Step;
    Snapshot.ScreenPercentage += (TargetScreenPct - Snapshot.ScreenPercentage) * Step;
    Snapshot.FoliageDistanceScale += (TargetFoliage - Snapshot.FoliageDistanceScale) * Step;
    Snapshot.AtmosphereQualityScale += (TargetAtmo - Snapshot.AtmosphereQualityScale) * Step;
    Snapshot.DistantNpcUpdateScale += (TargetNpcScale - Snapshot.DistantNpcUpdateScale) * Step;
    Snapshot.bSharpnessPriorityActive = (Snapshot.ScreenPercentage >= Smoother.Config.MaxScreenPercentage - 1.0f);

    ApplyUnrealScalabilityCVars(DeltaTime);
}

void UTerraVivaPerformanceSubsystem::ApplyUnrealScalabilityCVars(float DeltaTime)
{
    CVarUpdateCooldown = FMath::Max(0.0f, CVarUpdateCooldown - DeltaTime);
    if (CVarUpdateCooldown > 0.0f)
    {
        return;
    }

    auto SetIntCVar = [](const TCHAR* Name, int32 Value)
    {
        if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
        {
            Var->Set(Value, ECVF_SetByCode);
        }
    };

    // 1. Nivel 1: muestreo de Nubes Volumétricas y Fog Volumétrico
    const int32 TargetVolSamples = FMath::RoundToInt(FMath::Lerp(28.0f, 96.0f, Snapshot.VolumetricSampleScale));
    if (FMath::Abs(TargetVolSamples - AppliedVolumetricSamples) >= 8)
    {
        AppliedVolumetricSamples = TargetVolSamples;
        SetIntCVar(TEXT("r.VolumetricCloud.ViewRaySampleMaxCount"), AppliedVolSamples);
        SetIntCVar(TEXT("r.VolumetricFog.GridPixelSize"), AppliedVolumetricSamples < 52 ? 16 : (AppliedVolSamples < 76 ? 12 : 8));
    }

    // 2. Nivel 1: GTAO/SSAO, Depth of Field y reflejos Lumen antes de bajar nitidez primaria
    const int32 TargetAo = (Snapshot.AoAndDofScale < 0.2f) ? 0 : (Snapshot.AoAndDofScale < 0.55f ? 1 : (Snapshot.AoAndDofScale < 0.85f ? 2 : 3));
    const int32 TargetDof = (Snapshot.AoAndDofScale < 0.18f) ? 0 : (Snapshot.AoAndDofScale < 0.65f ? 1 : 2);
    if (TargetAo != AppliedAoLevel || TargetDof != AppliedDofQuality)
    {
        AppliedAoLevel = TargetAo;
        AppliedDofQuality = TargetDof;
        SetIntCVar(TEXT("r.AmbientOcclusionLevels"), AppliedAoLevel);
        SetIntCVar(TEXT("r.DepthOfFieldQuality"), AppliedDofQuality);
        SetIntCVar(TEXT("r.Lumen.Reflections.DownsampleFactor"), AppliedAoLevel <= 1 ? 2 : 1);
        SetIntCVar(TEXT("r.Lumen.ScreenProbeGather.RadianceCache.ProbeResolution"), AppliedAoLevel <= 1 ? 16 : 32);
    }

    // 3. Nivel 1: resolución de mapas de sombras
    const int32 TargetShadowRes = (Snapshot.ShadowQualityScale >= 0.84f) ? 2048 : (Snapshot.ShadowQualityScale >= 0.66f ? 1536 : 1024);
    if (TargetShadowRes != AppliedShadowResolution)
    {
        AppliedShadowResolution = TargetShadowRes;
        SetIntCVar(TEXT("r.Shadow.MaxResolution"), AppliedShadowResolution);
    }

    // 4. Nivel 2: r.ScreenPercentage únicamente tras agotar margen volumétrico/AO/sombras
    const float QuantizedPct = FMath::RoundToFloat(Snapshot.ScreenPercentage);
    if (FMath::Abs(QuantizedPct - AppliedScreenPercentage) >= 1.5f)
    {
        AppliedScreenPercentage = QuantizedPct;
        if (IConsoleVariable* CVarScreen = IConsoleManager::Get().FindConsoleVariable(TEXT("r.ScreenPercentage")))
        {
            CVarScreen->Set(AppliedScreenPercentage, ECVF_SetByCode);
        }
    }

    if (FMath::Abs(Snapshot.FoliageDistanceScale - AppliedFoliageScale) >= 0.05f)
    {
        AppliedFoliageScale = Snapshot.FoliageDistanceScale;
        if (IConsoleVariable* CVarFoliage = IConsoleManager::Get().FindConsoleVariable(TEXT("foliage.LODDistanceScale")))
        {
            CVarFoliage->Set(AppliedFoliageScale, ECVF_SetByCode);
        }
    }

    const int32 TargetFxQuality = (Snapshot.AtmosphereQualityScale < 0.65f) ? 1 : (Snapshot.AtmosphereQualityScale < 0.85f ? 2 : 3);
    if (TargetFxQuality != AppliedEffectsQuality)
    {
        AppliedEffectsQuality = TargetFxQuality;
        SetIntCVar(TEXT("sg.EffectsQuality"), AppliedEffectsQuality);
    }

    CVarUpdateCooldown = 0.35f;
}

void UTerraVivaPerformanceSubsystem::SyncCesiumAndNpcBudget(ACesium3DTileset* Tileset, float& OutDistantNpcTickInterval) const
{
    if (Tileset)
    {
        const double CurrentSse = Tileset->GetMaximumScreenSpaceError();
        const double AdaptiveBoost = (1.0 - static_cast<double>(Snapshot.FoliageDistanceScale)) * 18.0;
        Tileset->SetMaximumScreenSpaceError(FMath::Clamp(CurrentSse + AdaptiveBoost, 10.0, 28.0));
    }

    const float SafeScale = FMath::Clamp(Snapshot.DistantNpcUpdateScale, 0.28f, 1.0f);
    OutDistantNpcTickInterval = 0.016f / SafeScale;
}`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaAAARenderingOrchestrator.h',
    title: 'Orquestador AAA UE5: Lumen, Nanite, Nubes Volumétricas, PostProcess Cinematográfico y Niagara 5D',
    content: `#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Cesium3DTileset.h"
#include "CesiumSunSky.h"
#include "CentralBrainCoreSubsystem.h"
#include "TerraVivaAAARenderingOrchestrator.generated.h"

class AExponentialHeightFog;
class APlanarReflection;
class APostProcessVolume;
class ASkyAtmosphere;
class AVolumetricCloud;
class AWaterBodyOcean;
class AWaterBodyRiver;
class UNiagaraComponent;
class UMaterialParameterCollection;

/**
 * Orquestador AAA en tiempo real para Unreal Engine 5 + Cesium for Unreal:
 * - Activa y calibra Lumen GI/Reflejos + Planar Reflections + Substrate ClearCoat (Asfalto 0.85->0.08 y Fachadas Metal 0.9/Rough 0.05) + Nanite
 * - Sincroniza VolumetricClouds + Rayleigh/Mie SkyAtmosphere + ExponentialHeightFog con hora solar 4D y clima regional
 * - Gestiona Water System (AWaterBodyOcean, AWaterBodyRiver, UBuoyancyComponent y estela Kelvin + spray Niagara)
 * - Escala presupuesto de reflejos Planar/Lumen y teselación de agua leyendo UTerraVivaPerformanceSubsystem::GetRegimeWeight()
 */
UCLASS()
class TERRAVIVA_API ATerraVivaAAARenderingOrchestrator : public AActor
{
    GENERATED_BODY()

public:
    ATerraVivaAAARenderingOrchestrator();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaTime) override;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Cesium")
    TObjectPtr<ACesiumSunSky> CesiumSunSky;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Cesium")
    TObjectPtr<ACesium3DTileset> UrbanTileset;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Atmosphere")
    TObjectPtr<ASkyAtmosphere> SkyAtmosphereActor;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Atmosphere")
    TObjectPtr<AVolumetricCloud> VolumetricCloudActor;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Atmosphere")
    TObjectPtr<AExponentialHeightFog> HeightFogActor;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Reflections")
    TObjectPtr<APlanarReflection> CoastalPlanarReflection;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Water")
    TObjectPtr<AWaterBodyOcean> OceanWaterBody;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Water")
    TObjectPtr<AWaterBodyRiver> RiverWaterBody;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|PostProcess")
    TObjectPtr<APostProcessVolume> CinematicPostProcessVolume;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|VFX")
    TObjectPtr<UNiagaraComponent> RainPrecipitationNiagara;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|VFX")
    TObjectPtr<UNiagaraComponent> Filaments5DNiagara;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|VFX")
    TObjectPtr<UNiagaraComponent> BoatSprayAndWakeNiagara;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|AAA|Materials")
    TObjectPtr<UMaterialParameterCollection> UrbanPbrWetnessMPC;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|AAA")
    void ConfigureLumenAndNaniteDefaults();

    UFUNCTION(BlueprintCallable, Category = "TerraViva|AAA")
    void SyncCinematicAtmosphereAndEffects(
        float SolarHour4D,
        float WeatherSeverity,
        float HumidityNorm,
        float AqiHaze,
        float SpeedKmh,
        ETerraVivaBrainTravelMode TravelMode,
        bool bPhysics5DEnabled,
        float FifthDimCoupling
    );

    UFUNCTION(BlueprintCallable, Category = "TerraViva|AAA|Water")
    void SyncWaterBuoyancyAndBoatWake(AActor* BoatActor, float BoatSpeedMps, float SwellAmplitude);

private:
    float LastRainWetness = 0.0f;
    float ReflectionCaptureTimer = 0.0f;
};`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaAAARenderingOrchestrator.cpp',
    title: 'Implementación Orquestador AAA UE5 (Lumen, Nanite, VolumetricClouds, ACES/DoF y Niagara 5D)',
    content: `#include "TerraVivaAAARenderingOrchestrator.h"
#include "TerraVivaPerformanceSubsystem.h"
#include "BuoyancyComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/PlanarReflectionComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/VolumetricCloudComponent.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/PlanarReflection.h"
#include "Engine/PostProcessVolume.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "HAL/IConsoleManager.h"
#include "Materials/MaterialParameterCollectionInstance.h"
#include "NiagaraComponent.h"
#include "WaterBodyOceanActor.h"
#include "WaterBodyRiverActor.h"

ATerraVivaAAARenderingOrchestrator::ATerraVivaAAARenderingOrchestrator()
{
    PrimaryActorTick.bCanEverTick = true;
}

void ATerraVivaAAARenderingOrchestrator::BeginPlay()
{
    Super::BeginPlay();
    ConfigureLumenAndNaniteDefaults();
}

void ATerraVivaAAARenderingOrchestrator::ConfigureLumenAndNaniteDefaults()
{
    auto EnableIntCVar = [](const TCHAR* Name, int32 Value)
    {
        if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
        {
            Var->Set(Value, ECVF_SetByCode);
        }
    };

    // Lumen GI/Reflejos + Substrate PBR ClearCoat (asfalto mojado / cristales acristalados) + Planar/Water + Nanite
    EnableIntCVar(TEXT("r.DynamicGlobalIlluminationMethod"), 1);
    EnableIntCVar(TEXT("r.ReflectionMethod"), 1);
    EnableIntCVar(TEXT("r.Lumen.DiffuseIndirect.Allow"), 1);
    EnableIntCVar(TEXT("r.Lumen.Reflections.Allow"), 1);
    EnableIntCVar(TEXT("r.PlanarReflection.Enabled"), 1);
    EnableIntCVar(TEXT("r.Water.SingleLayer.Refraction"), 1);
    EnableIntCVar(TEXT("r.Nanite"), 1);

    if (CoastalPlanarReflection)
    {
        if (UPlanarReflectionComponent* PlanarComp = CoastalPlanarReflection->GetPlanarReflectionComponent())
        {
            PlanarComp->PrefilterRoughness = 0.04f;
            PlanarComp->ScreenPercentage = 85;
            PlanarComp->bCaptureEveryFrame = false; // Refresco adaptativo gobernado por RegimeWeight en Tick()
        }
    }

    if (CinematicPostProcessVolume)
    {
        CinematicPostProcessVolume->bUnbound = true;
        FPostProcessSettings& PP = CinematicPostProcessVolume->Settings;
        PP.bOverride_AutoExposureMethod = true;
        PP.AutoExposureMethod = AEM_Histogram;
        PP.bOverride_BloomIntensity = true;
        PP.BloomIntensity = 0.48f;
        PP.bOverride_BloomThreshold = true;
        PP.BloomThreshold = 0.95f;
        PP.bOverride_SceneFringeIntensity = true;
        PP.SceneFringeIntensity = 0.25f;
        PP.bOverride_ChromaticAberrationStartOffset = true;
        PP.ChromaticAberrationStartOffset = 0.55f;
        PP.bOverride_VignetteIntensity = true;
        PP.VignetteIntensity = 0.24f;
    }

    if (UrbanTileset)
    {
        UrbanTileset->SetGenerateSmoothNormals(true);
    }

    // Habilita soporte Nanite en mallas arquitectónicas locales cuando el pipeline lo permita
    if (UWorld* World = GetWorld())
    {
        for (TActorIterator<AActor> It(World); It; ++It)
        {
            TInlineComponentArray<UStaticMeshComponent*> MeshComps;
            It->GetComponents(MeshComps);
            for (UStaticMeshComponent* Comp : MeshComps)
            {
                if (UStaticMesh* Mesh = Comp ? Comp->GetStaticMesh() : nullptr)
                {
                    if (!Mesh->NaniteSettings.bEnabled && Mesh->GetNumTriangles(0) > 64)
                    {
                        Mesh->NaniteSettings.bEnabled = true;
                    }
                }
            }
        }
    }
}

void ATerraVivaAAARenderingOrchestrator::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);

    const UWorld* World = GetWorld();
    if (!World) return;

    float VolScale = 1.0f;
    float AoDofScale = 1.0f;
    float RegimeWeight = 0.0f;
    if (const UTerraVivaPerformanceSubsystem* Perf = World->GetSubsystem<UTerraVivaPerformanceSubsystem>())
    {
        const FTerraVivaPerformanceSnapshot Snap = Perf->GetPerformanceSnapshot();
        VolScale = Snap.VolumetricSampleScale;
        AoDofScale = Snap.AoAndDofScale;
        RegimeWeight = Snap.RegimeWeight;
    }

    // Escala frecuencia de captura Planar/Environment & teselación de agua según FFrameTimeSmoother::GetRegimeWeight()
    const float RefreshInterval = FMath::Lerp(0.38f, 2.60f, FMath::Clamp(RegimeWeight, 0.0f, 1.0f));
    ReflectionCaptureTimer -= DeltaTime;
    if (CoastalPlanarReflection && ReflectionCaptureTimer <= 0.0f)
    {
        ReflectionCaptureTimer = RefreshInterval;
        if (UPlanarReflectionComponent* PlanarComp = CoastalPlanarReflection->GetPlanarReflectionComponent())
        {
            PlanarComp->ScreenPercentage = FMath::RoundToInt(FMath::Lerp(90.0f, 45.0f, RegimeWeight));
            PlanarComp->UpdateScene();
        }
    }

    if (IConsoleVariable* WaterTessVar = IConsoleManager::Get().FindConsoleVariable(TEXT("r.Water.WaterMesh.TessellationFactor")))
    {
        const int32 WaterTessFactor = (RegimeWeight > 0.7f) ? 2 : (RegimeWeight > 0.35f ? 4 : 6);
        WaterTessVar->Set(WaterTessFactor, ECVF_SetByCode);
    }

    if (const UCentralBrainCoreSubsystem* Brain = World->GetSubsystem<UCentralBrainCoreSubsystem>())
    {
        const FTerraVivaBrainOutput Out = Brain->GetCurrentOutput();
        SyncCinematicAtmosphereAndEffects(
            12.0f,
            Out.WeatherIntensity * 2.0f,
            0.55f,
            Out.AqiHazeFactor,
            60.0f,
            ETerraVivaBrainTravelMode::Foot,
            true,
            Out.EffectiveFifthDimCoupling
        );
    }

    if (VolumetricCloudActor)
    {
        if (UVolumetricCloudComponent* CloudComp = VolumetricCloudActor->FindComponentByClass<UVolumetricCloudComponent>())
        {
            CloudComp->SetViewSampleCountScale(FMath::Clamp(VolScale, 0.35f, 1.0f));
        }
    }

    if (CinematicPostProcessVolume)
    {
        FPostProcessSettings& PP = CinematicPostProcessVolume->Settings;
        PP.bOverride_AmbientOcclusionIntensity = true;
        PP.AmbientOcclusionIntensity = FMath::Lerp(0.15f, 0.58f, AoDofScale);
    }
}

void ATerraVivaAAARenderingOrchestrator::SyncCinematicAtmosphereAndEffects(
    float SolarHour4D,
    float WeatherSeverity,
    float HumidityNorm,
    float AqiHaze,
    float SpeedKmh,
    ETerraVivaBrainTravelMode TravelMode,
    bool bPhysics5DEnabled,
    float FifthDimCoupling)
{
    const float Wx = FMath::Clamp(WeatherSeverity * 0.5f, 0.0f, 1.0f);
    LastRainWetness = FMath::Lerp(LastRainWetness, Wx, 0.15f);

    if (ASkyAtmosphere* SkyActor = SkyAtmosphereActor ? SkyAtmosphereActor.Get() : nullptr)
    {
        if (USkyAtmosphereComponent* Sky = SkyActor->GetComponent())
        {
            Sky->SetRayleighScatteringScale(FMath::Lerp(1.0f, 1.45f, AqiHaze));
            Sky->SetMieScatteringScale(0.004f + AqiHaze * 0.012f + Wx * 0.008f);
            Sky->SetMieAnisotropy(0.82f);
        }
    }

    if (HeightFogActor)
    {
        if (UExponentialHeightFogComponent* Fog = HeightFogActor->GetComponent())
        {
            Fog->SetFogDensity(FMath::Lerp(0.008f, 0.042f, FMath::Max(Wx, AqiHaze)) * (0.75f + HumidityNorm * 0.45f));
            Fog->SetFogHeightFalloff(FMath::Lerp(0.24f, 0.08f, Wx));
        }
    }

    if (CinematicPostProcessVolume)
    {
        FPostProcessSettings& PP = CinematicPostProcessVolume->Settings;
        const float SpeedNorm = FMath::Clamp(SpeedKmh / 280.0f, 0.0f, 1.0f);
        const float DayAlpha = 1.0f - FMath::Abs(SolarHour4D - 12.0f) / 12.0f;
        PP.BloomIntensity = FMath::Lerp(0.68f, 0.36f, DayAlpha);
        PP.SceneFringeIntensity = 0.18f + SpeedNorm * 0.38f;
        PP.bOverride_DepthOfFieldFocalDistance = true;
        PP.bOverride_DepthOfFieldFstop = true;
        PP.DepthOfFieldFocalDistance = (TravelMode == ETerraVivaBrainTravelMode::Pilot || TravelMode == ETerraVivaBrainTravelMode::Cockpit)
            ? 8500.0f
            : (TravelMode == ETerraVivaBrainTravelMode::Car ? 1500.0f : 1100.0f);
        PP.DepthOfFieldFstop = FMath::Lerp(4.2f, 2.2f, SpeedNorm);
    }

    if (UWorld* World = GetWorld())
    {
        if (UrbanPbrWetnessMPC)
        {
            if (UMaterialParameterCollectionInstance* MpcInst = World->GetParameterCollectionInstance(UrbanPbrWetnessMPC))
            {
                // Parámetros Substrate / ClearCoat para asfalto mojado (0.85 seco -> 0.08 lluvia) y muros cortina acristalados + Interior Mapping
                MpcInst->SetScalarParameterValue(TEXT("RainWetness"), LastRainWetness);
                MpcInst->SetScalarParameterValue(TEXT("AsphaltRoughness"), FMath::Lerp(0.85f, 0.08f, LastRainWetness));
                MpcInst->SetScalarParameterValue(TEXT("PuddleClearcoat"), FMath::Lerp(0.0f, 1.0f, LastRainWetness));
                MpcInst->SetScalarParameterValue(TEXT("PuddleSpecular"), FMath::Lerp(0.25f, 0.98f, LastRainWetness));
                MpcInst->SetScalarParameterValue(TEXT("TireRutContrast"), 0.58f);
                MpcInst->SetScalarParameterValue(TEXT("GlassMetalness"), 0.90f);
                MpcInst->SetScalarParameterValue(TEXT("GlassRoughness"), 0.05f);
                MpcInst->SetScalarParameterValue(TEXT("InteriorParallaxDepth"), 3.4f);
            }
        }
    }

    if (RainPrecipitationNiagara)
    {
        RainPrecipitationNiagara->SetVariableFloat(TEXT("User.RainIntensity"), Wx);
        RainPrecipitationNiagara->SetActive(Wx > 0.05f);
    }

    if (Filaments5DNiagara)
    {
        Filaments5DNiagara->SetActive(bPhysics5DEnabled);
        Filaments5DNiagara->SetVariableFloat(TEXT("User.Filaments5DIntensity"), FMath::Clamp(FifthDimCoupling, 0.1f, 1.0f));
    }
}

void ATerraVivaAAARenderingOrchestrator::SyncWaterBuoyancyAndBoatWake(AActor* BoatActor, float BoatSpeedMps, float SwellAmplitude)
{
    if (BoatActor)
    {
        if (UBuoyancyComponent* Buoyancy = BoatActor->FindComponentByClass<UBuoyancyComponent>())
        {
            Buoyancy->BuoyancyData.BuoyancyCoefficient = 1.25f;
            Buoyancy->BuoyancyData.BuoyancyDamp = 1050.0f;
            Buoyancy->BuoyancyData.MaxWaterForce = 12000.0f;
        }
    }

    if (OceanWaterBody)
    {
        OceanWaterBody->SetWaterWaves(OceanWaterBody->GetWaterWaves());
    }

    if (BoatSprayAndWakeNiagara)
    {
        const float SpeedNorm = FMath::Clamp(FMath::Abs(BoatSpeedMps) / 24.0f, 0.0f, 1.4f);
        BoatSprayAndWakeNiagara->SetActive(SpeedNorm > 0.05f || SwellAmplitude > 0.6f);
        BoatSprayAndWakeNiagara->SetVariableFloat(TEXT("User.BoatSpeed"), BoatSpeedMps);
        BoatSprayAndWakeNiagara->SetVariableFloat(TEXT("User.KelvinWakeStrength"), SpeedNorm);
        BoatSprayAndWakeNiagara->SetVariableFloat(TEXT("User.BowSprayRate"), FMath::Lerp(8.0f, 180.0f, FMath::Clamp(SpeedNorm * SwellAmplitude, 0.0f, 1.0f)));
    }
}`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaInputSmootherSubsystem.h',
    title: 'FInputChannelSmoother y Subsistema Adaptativo de Entrada, Cámara y Telemetría (UE5 · MIT / CC BY 4.0)',
    content: `/*
 * Module: InputChannelSmoother (FInputSmootherConfig / FInputChannelSmoother)
 * Attribution: Héctor Bienvenido Reynoso Rodríguez (Santiago de los Caballeros, RD · 2026)
 * Code License: MIT | Docs License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
 * Base Params: baseAlpha=0.15, regimeAlpha=0.50, outlierThreshold=2.5, regimeThreshold=1.35, regimeStreakRequired=3, maxDelta=1000.0
 */
#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "InputActionValue.h"
#include "TerraVivaInputSmootherSubsystem.generated.h"

class UChaosVehicleMovementComponent;
class USpringArmComponent;
class UCineCameraComponent;
class UBuoyancyComponent;

USTRUCT(BlueprintType)
struct TERRAVIVA_API FInputSmootherConfig
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float BaseAlpha = 0.15f; // Suavizado base ante micro-oscilaciones

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float RegimeAlpha = 0.50f; // Respuesta rápida ante giros sostenidos o aceleraciones continuas

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float OutlierThreshold = 2.5f; // Rechazo de picos aislados de entrada

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float RegimeThreshold = 1.35f; // Umbral relativo de cambio sostenido

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    int32 RegimeStreakRequired = 3; // Ciclos consecutivos para elevar RegimeWeight

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float MaxDelta = 1000.0f; // Límite de seguridad por muestra
};

/**
 * Filtro adaptativo nativo C++ por canal (puro UE5 C++) para ejes Enhanced Input,
 * SpringArmComponent, CineCameraComponent, ChaosVehicles, Water/Buoyancy y capa 4D/5D.
 */
USTRUCT(BlueprintType)
struct TERRAVIVA_API FInputChannelSmoother
{
    GENERATED_BODY()

public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    FInputSmootherConfig Config;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float InitialDevAbs = 1.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    float MinDevAbs = 0.01f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|InputSmoother")
    bool bRelativeClamp = false;

    void Reset(float InitialValue = 0.0f)
    {
        SmoothedValue = InitialValue;
        PrevRawValue = InitialValue;
        DevAbs = FMath::Max(0.001f, InitialDevAbs);
        RegimeStreak = 0;
        RegimeWeight = 0.0f;
        bInitialized = true;
    }

    float Update(float RawValue)
    {
        if (!FMath::IsFinite(RawValue))
        {
            return SmoothedValue;
        }
        if (!bInitialized)
        {
            Reset(RawValue);
            return SmoothedValue;
        }

        const float ClampedRaw = bRelativeClamp
            ? SmoothedValue + FMath::Clamp(RawValue - SmoothedValue, -Config.MaxDelta, Config.MaxDelta)
            : FMath::Clamp(RawValue, -Config.MaxDelta, Config.MaxDelta);

        const float StepChange = FMath::Abs(ClampedRaw - PrevRawValue);
        PrevRawValue = ClampedRaw;

        const float Diff = ClampedRaw - SmoothedValue;
        const float AbsDiff = FMath::Abs(Diff);
        const float SafeDev = FMath::Max(DevAbs, FMath::Max(0.0005f, MinDevAbs));

        const bool bIsOutlier = (AbsDiff > Config.OutlierThreshold * SafeDev) && (StepChange > SafeDev * 1.5f);
        const bool bIsSustainedShift = AbsDiff > SafeDev * Config.RegimeThreshold;

        if (bIsSustainedShift && !bIsOutlier)
        {
            ++RegimeStreak;
        }
        else
        {
            RegimeStreak = FMath::Max(0, RegimeStreak - 1);
        }

        const bool bRegimeConfirmed = RegimeStreak >= Config.RegimeStreakRequired;
        const float TargetRegime = bRegimeConfirmed ? 1.0f : 0.0f;
        RegimeWeight += 0.25f * (TargetRegime - RegimeWeight);

        float Alpha = Config.BaseAlpha + (Config.RegimeAlpha - Config.BaseAlpha) * RegimeWeight;
        if (bIsOutlier)
        {
            Alpha *= 0.2f;
        }

        SmoothedValue += Alpha * Diff;
        const float DevSample = bIsOutlier ? SafeDev : AbsDiff;
        DevAbs += 0.1f * (DevSample - DevAbs);
        return SmoothedValue;
    }

    float UpdateCyclic(float RawValue, float Period)
    {
        if (!FMath::IsFinite(RawValue) || Period <= KINDA_SMALL_NUMBER)
        {
            return SmoothedValue;
        }
        if (!bInitialized)
        {
            Reset(RawValue);
            return SmoothedValue;
        }
        const float Half = Period * 0.5f;
        float Delta = FMath::Fmod(RawValue - SmoothedValue, Period);
        if (Delta > Half) Delta -= Period;
        if (Delta < -Half) Delta += Period;
        return Update(SmoothedValue + Delta);
    }

    float GetValue() const { return SmoothedValue; }
    float GetRegimeWeight() const { return RegimeWeight; }
    bool IsInitialized() const { return bInitialized; }

private:
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "TerraViva|InputSmoother", meta = (AllowPrivateAccess = "true"))
    float SmoothedValue = 0.0f;

    float PrevRawValue = 0.0f;
    float DevAbs = 1.0f;
    int32 RegimeStreak = 0;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "TerraViva|InputSmoother", meta = (AllowPrivateAccess = "true"))
    float RegimeWeight = 0.0f;

    bool bInitialized = false;
};

USTRUCT(BlueprintType)
struct TERRAVIVA_API FSmoothedCameraTelemetryState
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly) FVector2D SmoothedLookAxis = FVector2D::ZeroVector;
    UPROPERTY(BlueprintReadOnly) FVector SmoothedFollowLocation = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly) float SmoothedFov = 45.0f;
    UPROPERTY(BlueprintReadOnly) float SmoothTelemetryKmh = 0.0f;
    UPROPERTY(BlueprintReadOnly) float LookRegimeWeight = 0.0f;
    UPROPERTY(BlueprintReadOnly) float SmoothSolarHour4D = 14.5f;
    UPROPERTY(BlueprintReadOnly) float SmoothFilament5D = 0.65f;
};

UCLASS()
class TERRAVIVA_API UTerraVivaInputSmootherSubsystem : public UWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|InputSmoother")
    void ResetAllChannels(const FVector& FocusLocation, float InitialYawDeg = 0.0f, float InitialPitchDeg = 0.0f, float InitialFov = 45.0f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|InputSmoother")
    FVector2D FilterEnhancedInputLookAxis(const FInputActionValue& LookActionValue);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|InputSmoother")
    void ApplyToSpringArmAndCineCamera(
        USpringArmComponent* SpringArm,
        UCineCameraComponent* CineCamera,
        const FVector2D& RawLookAxis,
        const FVector& TargetLocation,
        float TargetFov,
        float DeltaSeconds
    );

    UFUNCTION(BlueprintCallable, Category = "TerraViva|InputSmoother")
    float SampleVehicleAndWaterTelemetryKmh(
        const APawn* PlayerPawn,
        const UChaosVehicleMovementComponent* ChaosVehicleComp,
        const UBuoyancyComponent* BuoyancyComp
    );

    UFUNCTION(BlueprintCallable, Category = "TerraViva|InputSmoother")
    void SmoothEnvironmental4DAnd5D(float RawSolarHour4D, float RawFilamentCoupling5D, float& OutSolarHour4D, float& OutFilament5D);

    UFUNCTION(BlueprintPure, Category = "TerraViva|InputSmoother")
    FSmoothedCameraTelemetryState GetState() const { return State; }

protected:
    UPROPERTY() FInputChannelSmoother LookYawChannel;
    UPROPERTY() FInputChannelSmoother LookPitchChannel;
    UPROPERTY() FInputChannelSmoother PosXChannel;
    UPROPERTY() FInputChannelSmoother PosYChannel;
    UPROPERTY() FInputChannelSmoother PosZChannel;
    UPROPERTY() FInputChannelSmoother FovChannel;
    UPROPERTY() FInputChannelSmoother TelemetryKmhChannel;
    UPROPERTY() FInputChannelSmoother Solar4DChannel;
    UPROPERTY() FInputChannelSmoother Filament5DChannel;
    UPROPERTY() FSmoothedCameraTelemetryState State;
};`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaInputSmootherSubsystem.cpp',
    title: 'Implementación Subsistema Nativo C++ de Suavizado de Entrada, SpringArm, ChaosVehicles y Water (UE5)',
    content: `#include "TerraVivaInputSmootherSubsystem.h"
#include "BuoyancyComponent.h"
#include "ChaosVehicleMovementComponent.h"
#include "CineCameraComponent.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/SpringArmComponent.h"

void UTerraVivaInputSmootherSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
    Super::Initialize(Collection);

    LookYawChannel.bRelativeClamp = true;
    LookYawChannel.InitialDevAbs = 0.05f;
    LookYawChannel.MinDevAbs = 0.004f;

    LookPitchChannel.bRelativeClamp = true;
    LookPitchChannel.InitialDevAbs = 0.05f;
    LookPitchChannel.MinDevAbs = 0.004f;

    PosXChannel.bRelativeClamp = true;
    PosYChannel.bRelativeClamp = true;
    PosZChannel.bRelativeClamp = true;

    FovChannel.InitialDevAbs = 0.6f;
    FovChannel.MinDevAbs = 0.05f;
    FovChannel.Reset(45.0f);

    TelemetryKmhChannel.InitialDevAbs = 1.5f;
    TelemetryKmhChannel.MinDevAbs = 0.05f;
    TelemetryKmhChannel.Reset(0.0f);

    Solar4DChannel.Config.BaseAlpha = 0.14f;
    Solar4DChannel.Config.RegimeAlpha = 0.42f;
    Solar4DChannel.bRelativeClamp = true;
    Solar4DChannel.Reset(14.5f);

    Filament5DChannel.Config.BaseAlpha = 0.12f;
    Filament5DChannel.Config.RegimeAlpha = 0.40f;
    Filament5DChannel.Reset(0.65f);
}

void UTerraVivaInputSmootherSubsystem::ResetAllChannels(
    const FVector& FocusLocation,
    float InitialYawDeg,
    float InitialPitchDeg,
    float InitialFov)
{
    PosXChannel.Reset(FocusLocation.X);
    PosYChannel.Reset(FocusLocation.Y);
    PosZChannel.Reset(FocusLocation.Z);
    LookYawChannel.Reset(InitialYawDeg);
    LookPitchChannel.Reset(InitialPitchDeg);
    FovChannel.Reset(InitialFov);
    TelemetryKmhChannel.Reset(0.0f);
    State.SmoothedFollowLocation = FocusLocation;
    State.SmoothedFov = InitialFov;
    State.SmoothTelemetryKmh = 0.0f;
}

FVector2D UTerraVivaInputSmootherSubsystem::FilterEnhancedInputLookAxis(const FInputActionValue& LookActionValue)
{
    const FVector2D RawAxis = LookActionValue.Get<FVector2D>();
    State.SmoothedLookAxis.X = LookYawChannel.Update(RawAxis.X);
    State.SmoothedLookAxis.Y = LookPitchChannel.Update(RawAxis.Y);
    State.LookRegimeWeight = FMath::Max(LookYawChannel.GetRegimeWeight(), LookPitchChannel.GetRegimeWeight());
    return State.SmoothedLookAxis;
}

void UTerraVivaInputSmootherSubsystem::ApplyToSpringArmAndCineCamera(
    USpringArmComponent* SpringArm,
    UCineCameraComponent* CineCamera,
    const FVector2D& RawLookAxis,
    const FVector& TargetLocation,
    float TargetFov,
    float DeltaSeconds)
{
    const float SmoothedX = LookYawChannel.Update(RawLookAxis.X);
    const float SmoothedY = LookPitchChannel.Update(RawLookAxis.Y);
    State.SmoothedLookAxis = FVector2D(SmoothedX, SmoothedY);
    State.LookRegimeWeight = FMath::Max(LookYawChannel.GetRegimeWeight(), LookPitchChannel.GetRegimeWeight());

    State.SmoothedFollowLocation = FVector(
        PosXChannel.Update(TargetLocation.X),
        PosYChannel.Update(TargetLocation.Y),
        PosZChannel.Update(TargetLocation.Z));

    if (SpringArm)
    {
        FRotator ArmRot = SpringArm->GetRelativeRotation();
        ArmRot.Yaw += SmoothedX * 95.0f * DeltaSeconds;
        ArmRot.Pitch = FMath::Clamp(ArmRot.Pitch - SmoothedY * 75.0f * DeltaSeconds, -72.0f, 38.0f);
        SpringArm->SetRelativeRotation(ArmRot);
        SpringArm->CameraLagSpeed = FMath::Lerp(5.5f, 11.5f, State.LookRegimeWeight);
    }

    State.SmoothedFov = FovChannel.Update(FMath::Clamp(TargetFov, 15.0f, 95.0f));
    if (CineCamera)
    {
        CineCamera->SetFieldOfView(State.SmoothedFov);
        CineCamera->FocusSettings.ManualFocusDistance = FMath::Lerp(1100.0f, 4500.0f, FMath::Clamp(State.SmoothTelemetryKmh / 220.0f, 0.0f, 1.0f));
    }
}

float UTerraVivaInputSmootherSubsystem::SampleVehicleAndWaterTelemetryKmh(
    const APawn* PlayerPawn,
    const UChaosVehicleMovementComponent* ChaosVehicleComp,
    const UBuoyancyComponent* BuoyancyComp)
{
    float RawSpeedKmh = 0.0f;
    if (ChaosVehicleComp)
    {
        RawSpeedKmh = FMath::Abs(ChaosVehicleComp->GetForwardSpeed()) * 0.036f; // cm/s -> km/h
    }
    else if (PlayerPawn)
    {
        const float Mps = PlayerPawn->GetVelocity().Size() * 0.01f;
        RawSpeedKmh = Mps * 3.6f;
    }

    // Estabilidad extra sobre el agua cuando BuoyancyComponent está inmerso
    if (BuoyancyComp && BuoyancyComp->IsInWaterBody())
    {
        TelemetryKmhChannel.Config.BaseAlpha = 0.14f;
    }
    else
    {
        TelemetryKmhChannel.Config.BaseAlpha = 0.15f;
    }

    State.SmoothTelemetryKmh = TelemetryKmhChannel.Update(RawSpeedKmh);
    return State.SmoothTelemetryKmh;
}

void UTerraVivaInputSmootherSubsystem::SmoothEnvironmental4DAnd5D(
    float RawSolarHour4D,
    float RawFilamentCoupling5D,
    float& OutSolarHour4D,
    float& OutFilament5D)
{
    OutSolarHour4D = Solar4DChannel.UpdateCyclic(RawSolarHour4D, 24.0f);
    OutFilament5D = Filament5DChannel.Update(FMath::Clamp(RawFilamentCoupling5D, 0.0f, 1.5f));
    State.SmoothSolarHour4D = OutSolarHour4D;
    State.SmoothFilament5D = OutFilament5D;
}`,
  },
  {
    path: 'Source/TerraViva/Public/TerraVivaLodStreamingSubsystem.h',
    title: 'Controlador C++ Adaptativo de Streaming, Nanite, World Partition y LOD Bias (UE5)',
    content: `// Copyright (c) 2026 Héctor Bienvenido Reynoso Rodríguez — MIT License
// Documentation & Parameter Calibration: CC BY 4.0
// Pure Native Unreal Engine 5 C++ (Standalone UWorldSubsystem)

#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "TerraVivaLodStreamingSubsystem.generated.h"

class UCesium3DTileset;
class UNiagaraComponent;

UENUM(BlueprintType)
enum class EStreamingAction : uint8
{
    Steady          = 0 UMETA(DisplayName = "Steady"),
    PreloadPriority = 1 UMETA(DisplayName = "Preload Priority"),
    StepDownLOD     = 2 UMETA(DisplayName = "Step Down LOD")
};

USTRUCT(BlueprintType)
struct FStreamingControllerConfig
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float BaseAlpha = 0.14f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float RegimeAlpha = 0.55f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float OutlierThreshold = 2.4f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float RegimeThreshold = 1.35f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    int32 RegimeStreakRequired = 3;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float MaxSignalValue = 5000.0f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float HighLoadThreshold = 1.5f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "TerraViva|Streaming")
    float PreloadThreshold = 0.96f;
};

/**
 * Pure native C++ LOD & Asset Streaming Controller (zero heap allocations per tick).
 * Rejects isolated spikes so transient teleports or GC pauses never trigger thrashing.
 */
struct FLodStreamingController
{
    FStreamingControllerConfig Config;
    float MinDevAbs = 0.04f;
    float InitialDevAbs = 0.14f;

    void Reset(float InitialSignal = 0.5f)
    {
        const float Safe = FMath::Clamp(InitialSignal, 0.0f, Config.MaxSignalValue);
        RawSignal = Safe;
        SmoothedSignal = Safe;
        PrevRawSignal = Safe;
        DevAbs = InitialDevAbs;
        RegimeStreak = 0;
        RegimeWeight = 0.0f;
        bRegimeConfirmed = false;
        Action = EStreamingAction::Steady;
        PreloadFactor = 0.0f;
        StepDownFactor = 0.0f;
        HorizonDistanceScale = 1.0f;
        DistantLodBias = 1.0f;
        EnvRefreshScale = 1.0f;
        DistantFilament5DScale = 1.0f;
        WaterTessellationFactor = 1.0f;
        bInitialized = true;
    }

    EStreamingAction Update(float InRawSignal, float RenderPressureRatio = 1.0f)
    {
        if (!FMath::IsFinite(InRawSignal))
        {
            return Action;
        }

        const float SafeRaw = FMath::Clamp(InRawSignal, 0.0f, Config.MaxSignalValue);
        if (!bInitialized)
        {
            Reset(SafeRaw);
            return Action;
        }

        RawSignal = SafeRaw;
        const float StepChange = FMath::Abs(SafeRaw - PrevRawSignal);
        PrevRawSignal = SafeRaw;

        const float Diff = SafeRaw - SmoothedSignal;
        const float AbsDiff = FMath::Abs(Diff);
        const float SafeDev = FMath::Max(DevAbs, MinDevAbs);

        const bool bIsOutlier = (AbsDiff > Config.OutlierThreshold * SafeDev) && (StepChange > SafeDev * 1.5f);
        const bool bRatioShifted = (SmoothedSignal > 0.05f) &&
            (SafeRaw > SmoothedSignal * Config.RegimeThreshold || SafeRaw < SmoothedSignal / Config.RegimeThreshold);
        const bool bAbsShifted = AbsDiff > SafeDev * Config.RegimeThreshold;
        const bool bSustainedDemand = (SafeRaw >= Config.PreloadThreshold) && (AbsDiff > SafeDev * 0.75f);
        const bool bIsShifted = bRatioShifted || bAbsShifted || bSustainedDemand;

        if (bIsShifted && !bIsOutlier)
        {
            RegimeStreak += 1;
        }
        else
        {
            RegimeStreak = FMath::Max(0, RegimeStreak - 1);
        }

        bRegimeConfirmed = RegimeStreak >= Config.RegimeStreakRequired;
        const float TargetRegime = bRegimeConfirmed ? 1.0f : 0.0f;
        RegimeWeight += 0.25f * (TargetRegime - RegimeWeight);

        float Alpha = Config.BaseAlpha + (Config.RegimeAlpha - Config.BaseAlpha) * RegimeWeight;
        if (bIsOutlier)
        {
            Alpha *= 0.2f;
        }

        SmoothedSignal += Alpha * Diff;
        const float DevSample = bIsOutlier ? SafeDev : AbsDiff;
        DevAbs += 0.1f * (DevSample - DevAbs);

        const float SafeLoadRatio = FMath::IsFinite(RenderPressureRatio) ? FMath::Max(0.0f, RenderPressureRatio) : 1.0f;
        const float EffectiveLoad = FMath::Max(SmoothedSignal, SafeLoadRatio);
        const bool bRegimeActive = (RegimeWeight >= 0.35f) || bRegimeConfirmed;

        if (bIsOutlier && RegimeWeight < 0.25f)
        {
            Action = EStreamingAction::Steady;
        }
        else if (Action == EStreamingAction::StepDownLOD
            ? (EffectiveLoad >= Config.HighLoadThreshold * 0.86f)
            : (EffectiveLoad >= Config.HighLoadThreshold && (bRegimeActive || SafeLoadRatio >= Config.HighLoadThreshold)))
        {
            Action = EStreamingAction::StepDownLOD;
        }
        else if (Action == EStreamingAction::PreloadPriority
            ? (SmoothedSignal >= Config.PreloadThreshold * 0.84f)
            : (SmoothedSignal >= Config.PreloadThreshold && bRegimeActive))
        {
            Action = EStreamingAction::PreloadPriority;
        }
        else
        {
            Action = EStreamingAction::Steady;
        }

        const float TargetPreload = (Action == EStreamingAction::PreloadPriority)
            ? FMath::Clamp((SmoothedSignal - Config.PreloadThreshold * 0.8f) / 0.55f, 0.25f, 1.0f)
            : 0.0f;
        const float TargetStepDown = (Action == EStreamingAction::StepDownLOD)
            ? FMath::Clamp(0.38f + ((EffectiveLoad - Config.HighLoadThreshold) / FMath::Max(0.5f, Config.HighLoadThreshold * 0.6f)) * 0.62f, 0.25f, 1.0f)
            : 0.0f;

        const float BlendRate = 0.08f + 0.14f * RegimeWeight;
        PreloadFactor += (TargetPreload - PreloadFactor) * BlendRate;
        StepDownFactor += (TargetStepDown - StepDownFactor) * BlendRate;

        const float TargetHorizon = FMath::Clamp(1.0f + PreloadFactor * 0.24f - StepDownFactor * 0.26f, 0.72f, 1.26f);
        const float TargetLodBias = FMath::Clamp(1.0f - PreloadFactor * 0.12f + StepDownFactor * 0.34f, 0.86f, 1.36f);
        const float SustainedShiftLoad = FMath::Clamp(
            RegimeWeight * (Action == EStreamingAction::StepDownLOD ? 0.95f : 0.45f) + StepDownFactor * 0.55f,
            0.0f,
            1.0f);
        const float TargetEnvScale = 1.0f + SustainedShiftLoad * 1.65f;
        const float TargetFilament5D = FMath::Clamp(1.0f - StepDownFactor * 0.52f - RegimeWeight * 0.10f, 0.42f, 1.0f);

        HorizonDistanceScale += (TargetHorizon - HorizonDistanceScale) * 0.16f;
        DistantLodBias += (TargetLodBias - DistantLodBias) * 0.16f;
        EnvRefreshScale += (TargetEnvScale - EnvRefreshScale) * 0.14f;
        DistantFilament5DScale += (TargetFilament5D - DistantFilament5DScale) * 0.14f;
        WaterTessellationFactor = (StepDownFactor > 0.55f || (Action == EStreamingAction::StepDownLOD && RegimeWeight > 0.72f))
            ? 0.45f
            : (Action == EStreamingAction::StepDownLOD || StepDownFactor > 0.2f ? 0.72f : 1.0f);

        return Action;
    }

    EStreamingAction GetAction() const { return Action; }
    float GetSmoothedSignal() const { return SmoothedSignal; }
    float GetRegimeWeight() const { return RegimeWeight; }
    float GetPreloadFactor() const { return PreloadFactor; }
    float GetStepDownFactor() const { return StepDownFactor; }
    float GetHorizonDistanceScale() const { return HorizonDistanceScale; }
    float GetDistantLodBias() const { return DistantLodBias; }
    float GetEnvRefreshScale() const { return EnvRefreshScale; }
    float GetDistantFilament5DScale() const { return DistantFilament5DScale; }
    float GetWaterTessellationFactor() const { return WaterTessellationFactor; }

private:
    float RawSignal = 0.5f;
    float SmoothedSignal = 0.5f;
    float PrevRawSignal = 0.5f;
    float DevAbs = 0.14f;
    int32 RegimeStreak = 0;
    float RegimeWeight = 0.0f;
    bool bRegimeConfirmed = false;
    bool bInitialized = false;
    EStreamingAction Action = EStreamingAction::Steady;
    float PreloadFactor = 0.0f;
    float StepDownFactor = 0.0f;
    float HorizonDistanceScale = 1.0f;
    float DistantLodBias = 1.0f;
    float EnvRefreshScale = 1.0f;
    float DistantFilament5DScale = 1.0f;
    float WaterTessellationFactor = 1.0f;
};

USTRUCT(BlueprintType)
struct FLodStreamingTelemetry
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    EStreamingAction Action = EStreamingAction::Steady;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float SmoothedSignal = 0.5f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float RegimeWeight = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float HorizonDistanceScale = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float DistantLodBias = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float EnvRefreshScale = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float DistantFilament5DScale = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float NaniteMaxPixelsPerEdge = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "TerraViva|Streaming")
    float WorldPartitionStreamingBoost = 1.0f;
};

UCLASS()
class TERRAVIVA_API UTerraVivaLodStreamingSubsystem : public UWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Streaming")
    static float ComputeStreamingDemandSignal(float ForwardSpeedMps, float NearbyUrbanDensity, float SwellPressure = 0.0f);

    UFUNCTION(BlueprintCallable, Category = "TerraViva|Streaming")
    FLodStreamingTelemetry UpdateStreamingAndLodBudget(
        float ForwardSpeedMps,
        float NearbyUrbanDensity,
        float SwellPressure,
        float RenderPressureRatio,
        UCesium3DTileset* CesiumTileset = nullptr,
        UNiagaraComponent* DistantFilaments5D = nullptr);

    UFUNCTION(BlueprintPure, Category = "TerraViva|Streaming")
    const FLodStreamingTelemetry& GetStreamingTelemetry() const { return Telemetry; }

private:
    FLodStreamingController Controller;

    UPROPERTY(Transient)
    FLodStreamingTelemetry Telemetry;
};`,
  },
  {
    path: 'Source/TerraViva/Private/TerraVivaLodStreamingSubsystem.cpp',
    title: 'Implementación Subsistema UE5: Nanite, World Partition Streaming Priority, LOD Bias, Water & 5D Niagara',
    content: `// Copyright (c) 2026 Héctor Bienvenido Reynoso Rodríguez — MIT License
// Documentation & Parameter Calibration: CC BY 4.0

#include "TerraVivaLodStreamingSubsystem.h"
#include "Cesium3DTileset.h"
#include "Engine/World.h"
#include "HAL/IConsoleManager.h"
#include "NiagaraComponent.h"
#include "WorldPartition/WorldPartitionSubsystem.h"

void UTerraVivaLodStreamingSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
    Super::Initialize(Collection);
    Controller.Reset(0.5f);
}

float UTerraVivaLodStreamingSubsystem::ComputeStreamingDemandSignal(
    float ForwardSpeedMps,
    float NearbyUrbanDensity,
    float SwellPressure)
{
    const float SpeedNorm = FMath::Clamp(FMath::Abs(ForwardSpeedMps) / 62.0f, 0.0f, 2.2f);
    const float DensityNorm = FMath::Clamp(NearbyUrbanDensity, 0.0f, 1.0f);
    const float SwellNorm = FMath::Clamp(SwellPressure, 0.0f, 1.0f);
    return 0.34f + DensityNorm * 0.52f + SpeedNorm * 0.78f + SwellNorm * 0.22f;
}

FLodStreamingTelemetry UTerraVivaLodStreamingSubsystem::UpdateStreamingAndLodBudget(
    float ForwardSpeedMps,
    float NearbyUrbanDensity,
    float SwellPressure,
    float RenderPressureRatio,
    UCesium3DTileset* CesiumTileset,
    UNiagaraComponent* DistantFilaments5D)
{
    const float DemandSignal = ComputeStreamingDemandSignal(ForwardSpeedMps, NearbyUrbanDensity, SwellPressure);
    const EStreamingAction Action = Controller.Update(DemandSignal, RenderPressureRatio);

    Telemetry.Action = Action;
    Telemetry.SmoothedSignal = Controller.GetSmoothedSignal();
    Telemetry.RegimeWeight = Controller.GetRegimeWeight();
    Telemetry.HorizonDistanceScale = Controller.GetHorizonDistanceScale();
    Telemetry.DistantLodBias = Controller.GetDistantLodBias();
    Telemetry.EnvRefreshScale = Controller.GetEnvRefreshScale();
    Telemetry.DistantFilament5DScale = Controller.GetDistantFilament5DScale();

    // 1. Nanite error budget & World Partition / Texture Streaming Priority CVars
    const float NaniteEdgePx = FMath::Clamp(1.0f + Controller.GetStepDownFactor() * 1.6f - Controller.GetPreloadFactor() * 0.25f, 0.75f, 2.6f);
    const float StreamingBoost = FMath::Clamp(1.0f + Controller.GetPreloadFactor() * 1.4f - Controller.GetStepDownFactor() * 0.25f, 0.75f, 2.4f);
    Telemetry.NaniteMaxPixelsPerEdge = NaniteEdgePx;
    Telemetry.WorldPartitionStreamingBoost = StreamingBoost;

    if (IConsoleVariable* CVarNaniteEdge = IConsoleManager::Get().FindConsoleVariable(TEXT("r.Nanite.MaxPixelsPerEdge")))
    {
        CVarNaniteEdge->Set(NaniteEdgePx, ECVF_SetByCode);
    }
    if (IConsoleVariable* CVarStreamingBoost = IConsoleManager::Get().FindConsoleVariable(TEXT("r.Streaming.Boost")))
    {
        CVarStreamingBoost->Set(StreamingBoost, ECVF_SetByCode);
    }
    if (IConsoleVariable* CVarStaticLodBias = IConsoleManager::Get().FindConsoleVariable(TEXT("r.StaticMeshLODDistanceScale")))
    {
        CVarStaticLodBias->Set(Telemetry.DistantLodBias, ECVF_SetByCode);
    }
    if (IConsoleVariable* CVarFoliageLod = IConsoleManager::Get().FindConsoleVariable(TEXT("foliage.LODDistanceScale")))
    {
        CVarFoliageLod->Set(Telemetry.HorizonDistanceScale, ECVF_SetByCode);
    }
    if (IConsoleVariable* CVarWaterTess = IConsoleManager::Get().FindConsoleVariable(TEXT("r.Water.WaterMesh.TessellationFactor")))
    {
        CVarWaterTess->Set(Controller.GetWaterTessellationFactor(), ECVF_SetByCode);
    }

    // 2. World Partition Streaming Source prioritization during PreloadPriority
    if (UWorld* World = GetWorld())
    {
        if (UWorldPartitionSubsystem* WorldPartition = World->GetSubsystem<UWorldPartitionSubsystem>())
        {
            const bool bPrioritizeAhead = (Action == EStreamingAction::PreloadPriority);
            if (IConsoleVariable* CVarWpGridBias = IConsoleManager::Get().FindConsoleVariable(TEXT("wp.Runtime.RuntimeSpatialHashCellToLoadScale")))
            {
                CVarWpGridBias->Set(bPrioritizeAhead ? Telemetry.HorizonDistanceScale : 1.0f, ECVF_SetByCode);
            }
            (void)WorldPartition;
        }
    }

    // 3. Cesium 3D Tileset predictive horizon loading vs. distant SSE relaxation
    if (CesiumTileset)
    {
        CesiumTileset->SetMaximumScreenSpaceError(16.0 * Telemetry.DistantLodBias);
        CesiumTileset->SetPreloadAncestors(Action == EStreamingAction::PreloadPriority);
        CesiumTileset->SetPreloadSiblings(Action == EStreamingAction::PreloadPriority);
    }

    // 4. 5D Distant Filament Niagara Density Modulation
    if (DistantFilaments5D)
    {
        DistantFilaments5D->SetVariableFloat(TEXT("User.DistantFilamentDensity"), Telemetry.DistantFilament5DScale);
    }

    return Telemetry;
}`,
  },
];

export function buildCombinedUe5ExportText(): string {
  const filesBlock = UE5_SOURCE_FILES.map(
    (f) =>
      `// ============================================================================\n` +
      `// FILE: ${f.path}\n` +
      `// ${f.title}\n` +
      `// ============================================================================\n\n` +
      f.content
  ).join('\n\n');
  return `${SMOOTHING_ATTRIBUTION_HEADER}\n\n${filesBlock}`;
}



